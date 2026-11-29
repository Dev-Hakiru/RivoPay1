// E2E API smoke test for RIVO (run: bun scripts/smoke.ts)
const BASE = 'http://localhost:3000'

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
    console.error(`FAIL: ${label}`)
    process.exit(1)
  }
  console.log(`ok: ${label}`)
}

async function main() {
  // 1. Producer login + product list
  const login = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'demo@rivo.ao', password: 'demo1234' }),
  })
  assert(login.status === 200, 'producer login')
  const prodCookie = login.cookie!

  const products = (await req('/api/products', { cookie: prodCookie })).body as {
    products: Array<{ id: string; title: string; priceKz: number }>
  }
  assert(products.products.length >= 3, 'producer products listed')
  const ebook = products.products.find((p) => p.title.includes('WhatsApp'))!
  assert(Boolean(ebook), 'ebook found')

  // 2. Public checkout page data
  const pub = (await req(`/api/products/${ebook.id}`)).body as { product: { title: string }; bumps: unknown[]; pixelId: string | null }
  assert(pub.product.title.includes('WhatsApp'), 'public product fetch')
  assert(pub.pixelId === '112233445566778', 'pixel exposed for checkout')

  // 3. Exit offer server validation
  const exit = (await req('/api/exit-offer', { method: 'POST', body: JSON.stringify({ productId: ebook.id }) })).body as { priceKz: number }
  assert(exit.priceKz === 2500, 'exit offer 50% server-side (2500 Kz)')

  // 4. Create order with exit offer + bump + UTM
  const bumps = pub.bumps as Array<{ id: string; priceKz: number }>
  const created = (await req('/api/checkout', {
    method: 'POST',
    body: JSON.stringify({
      productId: ebook.id,
      buyerName: 'Teste Comprador',
      buyerEmail: 'teste.buyer@mail.ao',
      buyerPhone: '+244 900 000 000',
      bumpIds: [bumps[0].id],
      exitOffer: true,
      provider: 'PAYPAY',
      utm: { utm_source: 'smoke', utm_medium: 'test', utm_campaign: 'e2e' },
    }),
  })).body as { order: { id: string; number: number; entity: string; reference: string; totalKz: number } }
  assert(created.order.reference.length === 9, `order #${created.order.number} created, ref 9 digits, entity ${created.order.entity}`)
  assert(created.order.totalKz === 2500 + bumps[0].priceKz, `totalKz correct: ${created.order.totalKz}`)

  // 5. Proof upload
  const proof = (await req(`/api/checkout/${created.order.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ proofName: 'smoke.png', proofUrl: 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>').toString('base64') }),
  })).body as { ok: boolean }
  assert(proof.ok === true, 'proof uploaded -> PROOF_SENT')

  // 6. Producer sees order and approves
  const orders = (await req('/api/orders?days=7', { cookie: prodCookie })).body as { orders: Array<{ id: string; status: string }> }
  assert(orders.orders.some((o) => o.id === created.order.id), 'order visible to producer')
  const approved = (await req(`/api/orders/${created.order.id}`, {
    method: 'PATCH',
    cookie: prodCookie,
    body: JSON.stringify({ action: 'approve' }),
  })).body as { ok: boolean }
  assert(approved.ok, 'producer approved payment')

  // 7. Delivery unlocked
  const delivery = (await req(`/api/checkout/${created.order.id}/delivery`)).body as { delivery: { fileName: string | null } | null }
  assert(delivery.delivery?.fileName === 'ebook-vendas.pdf', 'delivery unlocked after approval')

  // 8. Metrics reflect sale
  const metrics = (await req('/api/metrics?days=7', { cookie: prodCookie })).body as { approvedKz: number; series: unknown[] }
  assert(metrics.approvedKz > 0 && metrics.series.length === 7, `metrics ok (approvedKz=${metrics.approvedKz})`)

  // 9. Admin overview
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@rivo.ao', password: 'admin1234' }),
  })
  assert(adminLogin.status === 200, 'admin login')
  const overview = (await req('/api/admin/overview', { cookie: adminLogin.cookie! })).body as { stats: { sellers: number; planRevenueKz: number } }
  assert(overview.stats.sellers >= 2, 'admin overview sellers')
  assert(overview.stats.planRevenueKz > 0, 'plan revenue computed')

  // 10. Subscription payment flow (producer generates reference)
  const sub = (await req('/api/subscription', {
    method: 'POST',
    cookie: prodCookie,
    body: JSON.stringify({ plan: 'BUSINESS', provider: 'PAYPAY' }),
  })).body as { payment: { id: string; entity: string; reference: string; amountKz: number } }
  assert(sub.payment.amountKz === 25000 && sub.payment.entity === '00100', 'subscription payment created (Business 25.000 Kz)')

  console.log('\nALL SMOKE TESTS PASSED')
}

main().catch((e) => {
  console.error('SMOKE FAILED:', e)
  process.exit(1)
})
