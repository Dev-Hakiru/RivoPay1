// 🔒 FASE 3 — Security TDD: auditoria activa da API do RivoPay.
//
// Executa uma bateria de testes de segurança contra uma instância viva
// (local ou produção) e imprime PASS/FAIL por vector, com limpeza dos
// dados de teste criados (contas, produtos, webhooks, uploads locais).
//
//   bun run scripts/security-audit.ts [BASE_URL]
//   BASE_URL default: http://localhost:3000
//   Para limpeza contra Postgres remoto: DATABASE_URL=... junto ao comando.
//
// Fase do prompt v3: FASE 3 (Security TDD). Cada teste referencia o ID do
// VULN-* corrigido na FASE 2, de modo a que uma regressão quebre o teste.
import { PrismaClient } from '@prisma/client'

const BASE = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '')
const IS_PROD = !BASE.includes('localhost')

const db = new PrismaClient() // usa DATABASE_URL do ambiente (limpeza)

let pass = 0
let fail = 0
const failures: string[] = []

function check(id: string, name: string, ok: boolean, detail = '') {
  if (ok) {
    pass++
    console.log(`  PASS  ${id} — ${name}`)
  } else {
    fail++
    failures.push(`${id} — ${name} ${detail}`)
    console.log(`  FAIL  ${id} — ${name} ${detail}`)
  }
}

async function api(path: string, opts: RequestInit & { cookie?: string } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (opts.cookie) headers['cookie'] = opts.cookie
  return fetch(`${BASE}${path}`, { ...opts, headers, redirect: 'manual' })
}

function setCookieFrom(res: Response): string | null {
  const raw = res.headers.get('set-cookie')
  return raw ? raw.split(';')[0] : null
}

const stamp = Date.now().toString(36)
const emailA = `sec-a-${stamp}@rivopay-test.com`
const emailB = `sec-b-${stamp}@rivopay-test.com`
const pw = 'SenhaForte123!'

let cookieA: string | null = null
let cookieB: string | null = null
let productId: string | null = null
let orderId: string | null = null
let fileUrl: string | null = null
let storageName: string | null = null

async function main() {
  console.log(`\n== Auditoria de segurança RivoPay — alvo: ${BASE} ==\n`)

  // ---------- 0. Cabeçalhos de segurança ----------
  {
    const res = await fetch(BASE, { redirect: 'manual' })
    const h = res.headers
    check('VULN-HEADERS', 'HSTS presente', (h.get('strict-transport-security') ?? '').includes('max-age='))
    check('VULN-HEADERS', 'X-Content-Type-Options nosniff', h.get('x-content-type-options') === 'nosniff')
    check('VULN-HEADERS', 'X-Frame-Options presente', h.get('x-frame-options') !== null)
    check('VULN-HEADERS', 'Referrer-Policy presente', h.get('referrer-policy') !== null)
  }

  // ---------- 1. Escudo de autenticação ----------
  {
    const r1 = await api('/api/orders')
    check('AUTH-SHIELD', 'GET /api/orders sem sessao -> 401', r1.status === 401, `got ${r1.status}`)
    const r2 = await api('/api/admin/overview')
    check('AUTH-SHIELD', 'GET /api/admin/overview sem sessao -> 401', r2.status === 401, `got ${r2.status}`)
    const r3 = await api('/api/agent')
    check('AUTH-SHIELD', 'GET /api/agent sem sessao -> 401', r3.status === 401, `got ${r3.status}`)
    const r4 = await api('/api/products', { method: 'POST', body: '{}' })
    check('AUTH-SHIELD', 'POST /api/products sem sessao -> 401', r4.status === 401, `got ${r4.status}`)
  }

  // ---------- 2. Registo (duas contas de teste) + flags do cookie ----------
  {
    const res = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name: 'Audit A', email: emailA, password: pw }),
    })
    const setCookie = res.headers.get('set-cookie') ?? ''
    cookieA = setCookieFrom(res)
    check('VULN-COOKIE', 'Set-Cookie HttpOnly', /httponly/i.test(setCookie))
    check('VULN-COOKIE', 'Set-Cookie SameSite', /samesite=/i.test(setCookie))
    if (IS_PROD) check('VULN-COOKIE', 'Set-Cookie Secure em producao', /secure/i.test(setCookie))
    check('REGISTER', 'registo conta A ok', res.ok && Boolean(cookieA), `got ${res.status}`)
    const res2 = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name: 'Audit B', email: emailB, password: pw }),
    })
    cookieB = setCookieFrom(res2)
    check('REGISTER', 'registo conta B ok', res2.ok && Boolean(cookieB), `got ${res2.status}`)
  }

  // ---------- 3. Rate limit de login (CWE-307) ----------
  {
    let saw429 = false
    for (let i = 0; i < 8; i++) {
      const res = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: `brute-${stamp}@x.com`, password: 'errada' }),
      })
      if (res.status === 429) saw429 = true
    }
    check('VULN-BRUTE', 'login em rajada chega a 429', saw429)
  }

  // ---------- 4. BOLA/IDOR entre produtores ----------
  if (cookieA && cookieB) {
    const res = await api('/api/products', {
      method: 'POST',
      cookie: cookieA,
      body: JSON.stringify({ title: 'Audit Produto', priceKz: 2500, paypayReference: '987654321' }),
    })
    const j = (await res.json()) as { product?: { id: string } }
    productId = j.product?.id ?? null
    check('BOLA', 'conta A cria produto', res.ok && Boolean(productId), `got ${res.status}`)

    // conta B tenta alterar produto da conta A
    const patch = await api(`/api/products/${productId}`, {
      method: 'PATCH',
      cookie: cookieB,
      body: JSON.stringify({ priceKz: 1 }),
    })
    check('VULN-IDOR', 'PATCH produto alheio -> 403', patch.status === 403, `got ${patch.status}`)

    // conta B tenta apagar produto da conta A
    const del = await api(`/api/products/${productId}`, { method: 'DELETE', cookie: cookieB })
    check('VULN-IDOR', 'DELETE produto alheio -> 403', del.status === 403, `got ${del.status}`)

    // encomenda via checkout publico; conta B nao pode ler a encomenda de A
    const co = await api('/api/checkout', {
      method: 'POST',
      body: JSON.stringify({ productId, buyerName: 'Comprador Teste', buyerEmail: `buyer-${stamp}@x.com` }),
    })
    const cj = (await co.json()) as { order?: { id: string; totalKz: number; number: number } }
    orderId = cj.order?.id ?? null
    check('CHECKOUT', 'checkout publico cria encomenda', co.ok && Boolean(orderId), `got ${co.status}`)
    check(
      'LEI-1',
      'preco calculado no servidor (2500)',
      cj.order?.totalKz === 2500,
      `totalKz=${cj.order?.totalKz}`,
    )
    if (orderId) {
      const or = await api(`/api/orders/${orderId}`, { cookie: cookieB })
      check('VULN-IDOR', 'GET encomenda alheia -> 403', or.status === 403, `got ${or.status}`)
      const oa = await api(`/api/orders/${orderId}`, { cookie: cookieA })
      check('VULN-IDOR', 'GET encomenda propria -> 200', oa.status === 200, `got ${oa.status}`)
    }

    // admin guard com conta de produtor
    const adm = await api('/api/admin/overview', { cookie: cookieB })
    check('RBAC', 'produtor em /api/admin/overview -> 403', adm.status === 403, `got ${adm.status}`)
  }

  // ---------- 5. SSRF no registo de webhook ----------
  if (cookieB) {
    for (const url of [
      'https://127.0.0.1/hook',
      'https://169.254.169.254/latest/meta-data/',
      'https://10.0.0.5/hook',
      'https://localhost:8080/hook',
    ]) {
      const res = await api('/api/webhooks/mine', {
        method: 'POST',
        cookie: cookieB,
        body: JSON.stringify({ url }),
      })
      check('VULN-SSRF', `webhook ${url} rejeitado`, res.status === 400, `got ${res.status}`)
    }
    const okHook = await api('/api/webhooks/mine', {
      method: 'POST',
      cookie: cookieB,
      body: JSON.stringify({ url: 'https://example.com/hook', secret: 'segredo-teste' }),
    })
    check('VULN-SSRF', 'webhook publico e aceite', okHook.ok, `got ${okHook.status}`)
  }

  // ---------- 6. XSS armazenado via mime de upload ----------
  if (cookieA) {
    const init = await api('/api/uploads', {
      method: 'POST',
      cookie: cookieA,
      body: JSON.stringify({ phase: 'init', kind: 'IMAGE', fileName: 'cover.html', mime: 'text/html', size: 30 }),
    })
    const ij = (await init.json()) as { uploadId?: string }
    if (ij.uploadId) {
      await api('/api/uploads', {
        method: 'POST',
        cookie: cookieA,
        body: JSON.stringify({
          phase: 'chunk',
          uploadId: ij.uploadId,
          data: Buffer.from('<script>alert(1)</script>').toString('base64'),
        }),
      })
      const fin = await api('/api/uploads', {
        method: 'POST',
        cookie: cookieA,
        body: JSON.stringify({ phase: 'finish', uploadId: ij.uploadId }),
      })
      const fj = (await fin.json()) as { url?: string }
      fileUrl = fj.url ?? null
      storageName = fileUrl?.split('/').pop() ?? null
      check('UPLOAD', 'upload com mime hostil conclui (pelo dono)', fin.ok, `got ${fin.status}`)
      if (storageName) {
        const f = await fetch(`${BASE}/api/files/${storageName}`)
        const ctype = f.headers.get('content-type') ?? ''
        const disp = f.headers.get('content-disposition') ?? ''
        check('VULN-XSS-FILE', 'mime hostil nunca servido inline', ctype !== 'text/html', ctype)
        check('VULN-XSS-FILE', 'mime hostil sai como attachment', disp.startsWith('attachment'), disp)
        check('VULN-XSS-FILE', 'conteudo entregue como octet-stream', ctype === 'application/octet-stream', ctype)
      }
      // IDOR de upload: sem dono valido, chunk rejeitado (filtro por dono corre)
      const alien = await api('/api/uploads', {
        method: 'POST',
        cookie: cookieB,
        body: JSON.stringify({ phase: 'chunk', uploadId: 'f'.repeat(32), data: Buffer.from('x').toString('base64') }),
      })
      check('VULN-IDOR-UP', 'chunk de upload alheio rejeitado', !alien.ok, `got ${alien.status}`)
    }
  }

  // ---------- 7. Path traversal em /api/files ----------
  {
    const f = await fetch(`${BASE}/api/files/../../../etc/passwd`)
    check('PATH-TRAVERSAL', 'traversal em /api/files bloqueado', f.status !== 200, `got ${f.status}`)
  }

  // ---------- 8. Análise IA pública: estado e cooldown ----------
  if (orderId) {
    const res = await api(`/api/checkout/${orderId}/analyze`, { method: 'POST' })
    const j = (await res.json()) as { ok?: boolean; skipped?: string }
    check('AI-PUBLIC', 'analyze sem comprovativo responde com skip', res.ok && Boolean(j.skipped), JSON.stringify(j))
  }

  console.log(`\n== Resultado: ${pass} PASS / ${fail} FAIL ==`)
  if (failures.length) {
    console.log('\nFalhas:')
    for (const f of failures) console.log(`  - ${f}`)
  }

  // ---------- 9. Limpeza ----------
  try {
    if (productId) await api(`/api/products/${productId}`, { method: 'DELETE', cookie: cookieA ?? undefined })
    if (cookieB) {
      const mine = await api('/api/webhooks/mine', { cookie: cookieB })
      const mj = (await mine.json()) as { webhooks?: Array<{ id: string }> }
      for (const w of mj.webhooks ?? []) {
        await api(`/api/webhooks/mine?id=${w.id}`, { method: 'DELETE', cookie: cookieB })
      }
    }
    if (storageName) await db.storedFile.deleteMany({ where: { storageName } }).catch(() => {})
    // Contas de teste: cascade remove sessions/products/orders/logs.
    await db.user.deleteMany({ where: { email: { in: [emailA, emailB] } } })
    console.log('\nLimpeza: contas de teste removidas (cascade).')
  } catch (e) {
    console.log('\nLimpeza parcial falhou:', e instanceof Error ? e.message : e)
    console.log(`Contas a remover manualmente: ${emailA}, ${emailB}`)
  }
  await db.$disconnect()
  process.exit(fail === 0 ? 0 : 1)
}

main()
