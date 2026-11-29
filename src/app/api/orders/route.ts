import { db } from '@/lib/db'
import { requireUser, handleRouteError, jsonError } from '@/lib/session'

export async function GET(req: Request) {
  try {
    const user = await requireUser()
    const sp = new URL(req.url).searchParams
    const scopeAll = sp.get('scope') === 'all' && user.role === 'ADMIN'

    const days = Number(sp.get('days') || 0)
    const status = sp.get('status') ?? ''
    const q = (sp.get('q') ?? '').trim().toLowerCase()

    const since = days > 0 ? new Date(Date.now() - days * 24 * 3600 * 1000) : null

    const orders = await db.order.findMany({
      where: {
        ...(scopeAll ? {} : { sellerId: user.id }),
        ...(since ? { createdAt: { gte: since } } : {}),
        ...(status ? { status } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        product: { select: { title: true } },
        seller: { select: { name: true, email: true } },
      },
      take: 500,
    })

    const filtered = q
      ? orders.filter(
          (o) =>
            String(o.number).includes(q) ||
            o.buyerName.toLowerCase().includes(q) ||
            o.buyerEmail.toLowerCase().includes(q) ||
            o.product.title.toLowerCase().includes(q),
        )
      : orders

    return Response.json({
      orders: filtered.map((o) => ({
        id: o.id,
        number: o.number,
        sellerName: scopeAll ? o.seller.name : undefined,
        productTitle: o.product.title,
        buyerName: o.buyerName,
        buyerEmail: o.buyerEmail,
        buyerPhone: o.buyerPhone,
        totalKz: o.totalKz,
        status: o.status,
        provider: o.provider,
        hasProof: Boolean(o.proofUrl),
        aiVerdict: o.aiVerdict,
        utmSource: o.utmSource,
        utmMedium: o.utmMedium,
        utmCampaign: o.utmCampaign,
        utmContent: o.utmContent,
        utmTerm: o.utmTerm,
        srcParam: o.srcParam,
        sckParam: o.sckParam,
        createdAt: o.createdAt,
        reviewedAt: o.reviewedAt,
      })),
    })
  } catch (err) {
    return handleRouteError(err)
  }
}
