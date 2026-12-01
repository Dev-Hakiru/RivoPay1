// E2E API smoke test for RIVO (run: bun scripts/smoke.ts)
// Self-sufficient: registers a temporary producer via the signup API, creates
// its own product + order bump, exercises the full sales flow (checkout,
// proof, approval, delivery, metrics, admin overview, subscription payment)
// and cleans up afterwards. No demo seed data required.
//
// NOTE: the DATABASE_URL below is read from .env because interactive shells
// may still export a stale SQLite URL that would override .env.
import { readFileSync } from 'node:fs'
import { PrismaClient } from '@prisma/client'

const BASE = 'http://localhost:3000'

// Keep the DB connection in sync with the project's .env (Supabase), not with
// whatever DATABASE_URL happens to be exported in the current shell.
try {
  const envFile = readFileSync(new URL('../.env', import.meta.url), 'utf8')
  const match = envFile.match(/^DATABASE_URL=(.*)$/m)
  if (match && match[1].trim().startsWith('postgresql')) {
    process.env.DATABASE_URL = match[1].trim()
  }
} catch {
  // .env missing: fall back to whatever the environment already provides
}

const cleanupDb = new PrismaClient()
const CLEANUP_EMAIL_PREFIX = 'smoke.'
const cleanupEmail = `${CLEANUP_EMAIL_PREFIX}${Date.now()}@rivo.test`

async function req(path: string, opts: RequestInit & { cookie?: string } = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (opts.cookie) headers['Cookie'] = opts.cookie
  const res = await fetch(`${BASE}${path}`, { ...opts, headers })
  const setCookie = res.headers.get('set-cookie')
  let cookie: string | undefined
  if (setCookie) cookie = setCookie.split(';')[0]
  let body: unknown
  try {
    body = await res.json()
  } catch {
    body = null
  }
  return { status: res.status, body, cookie }
}

function assert(cond: boolean, label: string) {
  if (!cond) {
    // Throw instead of process.exit so the finally-cleanup still runs.
    throw new Error(`FAIL: ${label}`)
  }
  console.log(`ok: ${label}`)
}

async function main() {
  // 1. Register a temporary producer (TRIAL subscription, allowed to sell)
  const reg = await req('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Smoke Producer',
      email: cleanupEmail,
      password: 'smoke1234',
    }),
  })
  assert(reg.status === 200, `producer registered (${cleanupEmail})`)
  const prodCookie = reg.cookie!
  const producer = reg.body as { user: { id: string } }
  assert(Boolean(producer.user?.id), 'producer session cookie issued')

  // 2. Create a product with a manual PayPay reference and a delivery file
  const ebook = (await req('/api/products', {
    method: 'POST',
    cookie: prodCookie,
    body: JSON.stringify({
      title: 'Smoke Ebook Marketing',
      headline: 'Guia de teste E2E',
      priceKz: 5000,
      paypayReference: '784512309',
      countdownMinutes: 15,
      fileUrl: 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 smoke').toString('base64'),
      fileName: 'smoke-ebook.pdf',
    }),
  })).body as { ok: boolean; product: { id: string } }
  assert(ebook.ok === true && Boolean(ebook.product?.id), 'product created with manual reference')

  const productId = ebook.product.id

  // 3. Create an order bump
  const bump = (await req('/api/bumps', {
    method: 'POST',
    cookie: prodCookie,
    body: JSON.stringify({ productId, title: 'Guia Bonus', description: 'Extra', priceKz: 1500 }),
  })).body as { ok: boolean; bump: { id: string; priceKz: number } }
  assert(bump.ok === true && bump.bump.priceKz === 1500, 'order bump created')

  // 4. Public product fetch (checkout page data)
  const pub = (await req(`/api/products/${productId}`)).body as {
    product: { id: string }
    bumps: Array<{ id: string }>
    pixelId: string | null
  }
  assert(pub.product?.id === productId && pub.bumps.length === 1, 'public product fetch with bump')

  // 5. Exit offer validated on the server (50% of 5000 Kz)
  const exit = (await req('/api/exit-offer', {
    method: 'POST',
    body: JSON.stringify({ productId }),
  })).body as { priceKz: number }
  assert(exit.priceKz === 2500, `exit offer 50% server-side (${exit.priceKz} Kz)`)

  // 6. Create order with exit offer + bump + UTM (PAYPAY entity is fixed at 10116)
  const created = (await req('/api/checkout', {
    method: 'POST',
    body: JSON.stringify({
      productId,
      buyerName: 'Teste Comprador',
      buyerEmail: 'teste.buyer@mail.ao',
      buyerPhone: '+244 900 000 000',
      bumpIds: [bump.bump.id],
      exitOffer: true,
      provider: 'PAYPAY',
      utm: { utm_source: 'smoke', utm_medium: 'test', utm_campaign: 'e2e' },
    }),
  })).body as {
    order: { id: string; number: number; entity: string; reference: string; totalKz: number; createdAt: string }
  }
  assert(created.order.entity === '10116', `entity fixed at 10116 (${created.order.entity})`)
  assert(created.order.reference === '784512309', `manual reference applied (${created.order.reference})`)
  assert(created.order.totalKz === 2500 + 1500, `totalKz correct: ${created.order.totalKz}`)
  assert(typeof created.order.createdAt === 'string', 'createdAt returned for countdown')

  // 7. Proof upload -> PROOF_SENT
  const proof = (await req(`/api/checkout/${created.order.id}`, {
    method: 'PATCH',
    body: JSON.stringify({
      proofName: 'smoke.png',
      proofUrl:
        'data:image/svg+xml;base64,' +
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>').toString('base64'),
    }),
  })).body as { ok: boolean }
  assert(proof.ok === true, 'proof uploaded -> PROOF_SENT')

  // 8. Producer sees the order and approves it
  const orders = (await req('/api/orders?days=7', { cookie: prodCookie })).body as {
    orders: Array<{ id: string; status: string }>
  }
  assert(orders.orders.some((o) => o.id === created.order.id), 'order visible to producer')
  const approved = (await req(`/api/orders/${created.order.id}`, {
    method: 'PATCH',
    cookie: prodCookie,
    body: JSON.stringify({ action: 'approve' }),
  })).body as { ok: boolean }
  assert(approved.ok === true, 'producer approved payment')

  // 9. Delivery unlocked after approval
  const delivery = (await req(`/api/checkout/${created.order.id}/delivery`)).body as {
    delivery: { fileName: string | null } | null
  }
  assert(delivery.delivery?.fileName === 'smoke-ebook.pdf', 'delivery unlocked after approval')

  // 10. Metrics reflect the approved sale
  const metrics = (await req('/api/metrics?days=7', { cookie: prodCookie })).body as {
    approvedKz: number
    series: unknown[]
  }
  assert(metrics.approvedKz === 4000 && metrics.series.length === 7, `metrics ok (approvedKz=${metrics.approvedKz})`)

  // 11. Admin overview (main admin account from prisma/seed.ts)
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'brauliorui41@gmail.com', password: '@Hakiru007' }),
  })
  assert(adminLogin.status === 200, 'admin login (brauliorui41@gmail.com)')
  const overview = (await req('/api/admin/overview', { cookie: adminLogin.cookie! })).body as {
    stats: { sellers: number }
  }
  assert(overview.stats?.sellers === 1, `admin overview sellers (${overview.stats?.sellers}) — only the smoke producer is a PRODUCER`)

  // 12. Subscription payment uses the fixed platform entity
  const sub = (await req('/api/subscription', {
    method: 'POST',
    cookie: prodCookie,
    body: JSON.stringify({ plan: 'BUSINESS', provider: 'PAYPAY' }),
  })).body as { payment: { entity: string; reference: string; amountKz: number } }
  assert(sub.payment.amountKz === 25000, `subscription Business 25.000 Kz (${sub.payment.amountKz})`)
  assert(sub.payment.entity === '10116', `subscription entity fixed at 10116 (${sub.payment.entity})`)

  console.log('\nALL SMOKE TESTS PASSED')
}

main()
  .catch((e) => {
    console.error('SMOKE FAILED:', e.message)
    process.exitCode = 1
  })
  .finally(async () => {
    // Cleanup: removing the temporary producer cascades to product, bump,
    // order, notifications and subscription payments (Prisma onDelete: Cascade).
    try {
      const user = await cleanupDb.user.findUnique({ where: { email: cleanupEmail }, select: { id: true } })
      if (user) {
        await cleanupDb.user.delete({ where: { id: user.id } })
        console.log('cleanup: dados temporarios do smoke removidos da base')
      }
    } catch (e) {
      console.warn(`cleanup aviso: nao foi possivel remover ${cleanupEmail} — ${String(e).slice(0, 200)}`)
    } finally {
      await cleanupDb.$disconnect()
    }
  })
