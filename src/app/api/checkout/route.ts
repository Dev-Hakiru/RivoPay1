import { db } from '@/lib/db'
import { after } from 'next/server'
import { genReference, jsonError, handleRouteError, getFreshSubscription, RIVO_ENTITY } from '@/lib/session'
import { dispatchWebhooks } from '@/lib/webhooks'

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
    let product = await db.product.findUnique({ where: { id: productId } })
    if (!product) product = await db.product.findUnique({ where: { slug: productId } })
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

    // Payment methods available: the producer enables/disables PayPay and
    // E-Kwanza in the Integracoes tab (missing Integration row = enabled).
    const methodRows = await db.integration.findMany({
      where: { userId: product.sellerId, provider: { in: ['PAYPAY', 'EKWANZA'] } },
      select: { provider: true, active: true },
    })
    const enabled: Record<string, boolean> = { PAYPAY: true, EKWANZA: true }
    for (const row of methodRows) enabled[row.provider] = row.active

    // The buyer's preferred method (or the product's only manual reference)
    // wins, but a method the producer disabled is skipped in favour of the
    // other one. Both disabled -> clear error, no order is created.
    const wantsEkwanza = !(product.paypayReference ?? '').trim() && (product.ekwanzaReference ?? '').trim()
    const preferred = ['PAYPAY', 'EKWANZA'].includes(body.provider ?? '')
      ? (body.provider as string)
      : wantsEkwanza
        ? 'EKWANZA'
        : 'PAYPAY'
    const candidates = preferred === 'PAYPAY' ? ['PAYPAY', 'EKWANZA'] : ['EKWANZA', 'PAYPAY']
    const provider = candidates.find((c) => enabled[c])
    if (!provider) {
      return jsonError('Este vendedor nao tem metodos de pagamento activos de momento.', 402)
    }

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

    // Payment routing: entities are platform-fixed; the reference comes from the
    // product (manually defined by the producer in the wizard). Legacy products
    // without a manual reference still get a generated one so checkout never breaks.
    const entity = RIVO_ENTITY[provider] ?? '10116'
    const manualReference = provider === 'PAYPAY' ? product.paypayReference : product.ekwanzaReference
    const reference = (manualReference ?? '').trim() || genReference()

    // SEGURANCA [VULN-NUM-RACE]: numero de encomenda a prova de corrida
    // (CWE-367). Ler max+1 fora de transacao deixava duas compras concorrentes
    // com o MESMO numero — a segunda rebentava no @unique e devolvia 500 ao
    // comprador. Aqui o @unique e o arbitro: cria-se com o candidato e, em
    // caso de colisao (P2002), re-le o max e tenta de novo.
    const isUniqueViolation = (e: unknown): boolean =>
      typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2002'

    const utm = body.utm ?? {}
    const cut = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 300) : null)

    let order: Awaited<ReturnType<typeof db.order.create>> | null = null
    for (let attempt = 0; attempt < 5; attempt++) {
      const last = await db.order.findFirst({ orderBy: { number: 'desc' }, select: { number: true } })
      const candidate = (last?.number ?? 0) + 1
      try {
        order = await db.order.create({
          data: {
            number: candidate,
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
        break
      } catch (e) {
        if (isUniqueViolation(e) && attempt < 4) continue
        throw e
      }
    }
    if (!order) return jsonError('Sistema ocupado. Tenta de novo em segundos.', 503)

    await db.notification.create({
      data: {
        userId: product.sellerId,
        title: `Nova encomenda #${order.number}`,
        body: `${buyerName} registou uma encomenda de ${product.title}. Aguarda comprovativo.`,
        kind: 'ORDER',
      },
    })

    // Notificacao de compra: webhooks do proprio produtor (evento order.created).
    // Best-effort e fire-and-forget: nunca segura a resposta do checkout.
    // Corre: dentro de after() para sobreviver ao congelamento do lambda em
    // serverless — uma promise solta (void) e morta quando a resposta volta.
    void after(async () => {
      await dispatchWebhooks(
        'order.created',
        sub.plan,
        {
          order: {
            id: order.id,
            number: order.number,
            product: product.title,
            buyer: { name: buyerName, email: buyerEmail, phone: buyerPhone },
            amounts: { productKz: order.productKz, bumpKz: order.bumpKz, discountKz: order.discountKz, totalKz: order.totalKz },
            status: 'PENDING',
            payment: { provider: order.provider, entity: order.entity, reference: order.reference },
            utm: {
              source: order.utmSource, medium: order.utmMedium, campaign: order.utmCampaign,
              content: order.utmContent, term: order.utmTerm, src: order.srcParam, sck: order.sckParam,
            },
            createdAt: order.createdAt,
          },
        },
        { sellerId: product.sellerId },
      ).catch(() => [])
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
        createdAt: order.createdAt,
      },
    })
  } catch (err) {
    return handleRouteError(err)
  }
}
