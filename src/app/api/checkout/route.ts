import { db } from '@/lib/db'
import { genReference, jsonError, handleRouteError, getFreshSubscription } from '@/lib/session'

type CheckoutBody = {
  productId?: string
  buyerName?: string
  buyerEmail?: string
  buyerPhone?: string
  bumpIds?: string[]
  exitOffer?: boolean
  provider?: string
  utm?: Record<string, string>
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as CheckoutBody
    const productId = body.productId ?? ''
    const product = await db.product.findUnique({ where: { id: productId } })
    if (!product || !product.active) {
      return jsonError('Este produto nao esta disponivel ou o link ja nao e valido.', 404)
    }

    // Seller must have a live subscription to sell (parity: "Assinatura expirada ou por activar").
    const sub = await getFreshSubscription(product.sellerId)
    if (!sub || sub.status === 'EXPIRED' || sub.status === 'SUSPENDED') {
      return jsonError('As vendas deste vendedor estao temporariamente suspensas (assinatura expirada).', 402)
    }

    const buyerName = (body.buyerName ?? '').trim().slice(0, 160)
    const buyerEmail = (body.buyerEmail ?? '').trim().toLowerCase().slice(0, 200)
    const buyerPhone = (body.buyerPhone ?? '').trim().slice(0, 40) || null
    if (buyerName.length < 2) return jsonError('Indica o teu nome completo.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail)) return jsonError('Email invalido.')

    const provider = ['PAYPAY', 'EKWANZA', 'MULTICAIXA'].includes(body.provider ?? '')
      ? (body.provider as string)
      : 'PAYPAY'

    // Server-side price computation. Exit offer: 50% off the product only, bumps keep normal price.
    let productKz = product.promoPriceKz && product.promoPriceKz > 0 ? product.promoPriceKz : product.priceKz
    let discountKz = 0
    if (body.exitOffer === true) {
      discountKz = Math.ceil(productKz * 0.5)
      productKz -= discountKz
    }

    const bumpIds = Array.isArray(body.bumpIds) ? body.bumpIds.slice(0, 10) : []
    let bumpKz = 0
    if (bumpIds.length > 0) {
      const bumps = await db.orderBump.findMany({
        where: { productId: product.id, active: true, id: { in: bumpIds } },
      })
      bumpKz = bumps.reduce((acc, b) => acc + b.priceKz, 0)
    }

    const totalKz = productKz + bumpKz

    // Payment reference data from seller integrations (fallback to defaults).
    let entity = '0045'
    if (provider === 'PAYPAY') {
      const intg = await db.integration.findFirst({ where: { userId: product.sellerId, provider: 'PAYPAY', active: true } })
      entity = intg?.entity ?? '0045'
    } else if (provider === 'EKWANZA') {
      const intg = await db.integration.findFirst({ where: { userId: product.sellerId, provider: 'EKWANZA', active: true } })
      entity = intg?.entity ?? '00100'
    } else {
      const intg = await db.integration.findFirst({ where: { userId: product.sellerId, provider: 'MULTICAIXA', active: true } })
      entity = intg?.entity ?? '0023'
    }
    const reference = genReference()

    const last = await db.order.findFirst({ orderBy: { number: 'desc' }, select: { number: true } })
    const number = (last?.number ?? 0) + 1

    const utm = body.utm ?? {}
    const cut = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 300) : null)

    const order = await db.order.create({
      data: {
        number,
        sellerId: product.sellerId,
        productId: product.id,
        buyerName,
        buyerEmail,
        buyerPhone,
        productKz,
        bumpKz,
        discountKz,
        totalKz,
        status: 'PENDING',
        provider,
        entity,
        reference,
        utmSource: cut(utm.utm_source),
        utmMedium: cut(utm.utm_medium),
        utmCampaign: cut(utm.utm_campaign),
        utmContent: cut(utm.utm_content),
        utmTerm: cut(utm.utm_term),
        srcParam: cut(utm.src),
        sckParam: cut(utm.sck),
      },
    })

    await db.notification.create({
      data: {
        userId: product.sellerId,
        title: `Nova encomenda #${number}`,
        body: `${buyerName} registou uma encomenda de ${product.title}. Aguarda comprovativo.`,
        kind: 'ORDER',
      },
    })

    return Response.json({
      ok: true,
      order: {
        id: order.id,
        number: order.number,
        status: order.status,
        provider: order.provider,
        entity: order.entity,
        reference: order.reference,
        productKz: order.productKz,
        bumpKz: order.bumpKz,
        discountKz: order.discountKz,
        totalKz: order.totalKz,
      },
    })
  } catch (err) {
    return handleRouteError(err)
  }
}
