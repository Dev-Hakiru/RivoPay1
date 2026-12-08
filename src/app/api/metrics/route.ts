import { db } from '@/lib/db'
import { requireUser, handleRouteError, getFreshSubscription } from '@/lib/session'

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10)
}

export async function GET(req: Request) {
  try {
    const user = await requireUser()
    const days = Number(new URL(req.url).searchParams.get('days') || 7)
    const period = [7, 15, 30].includes(days) ? days : 7
    const since = new Date(Date.now() - period * 24 * 3600 * 1000)

    const orders = await db.order.findMany({
      where: { sellerId: user.id, createdAt: { gte: since } },
      orderBy: { createdAt: 'asc' },
    })

    const approved = orders.filter((o) => o.status === 'APPROVED')
    const approvedKz = approved.reduce((acc, o) => acc + o.totalKz, 0)
    const pending = orders.filter((o) => o.status === 'PENDING' || o.status === 'PROOF_SENT')

    // Series per day (approved only).
    const seriesMap = new Map<string, { count: number; kz: number }>()
    for (let i = period - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 3600 * 1000)
      seriesMap.set(dayKey(d), { count: 0, kz: 0 })
    }
    for (const o of approved) {
      const key = dayKey(o.createdAt)
      const cur = seriesMap.get(key)
      if (cur) {
        cur.count += 1
        cur.kz += o.totalKz
      }
    }
    const series = Array.from(seriesMap.entries()).map(([date, v]) => ({
      date,
      count: v.count,
      kz: v.kz,
    }))

    // Top products by approved revenue.
    const productMap = new Map<string, { title: string; count: number; kz: number }>()
    for (const o of approved) {
      const product = await db.product.findUnique({ where: { id: o.productId }, select: { title: true } })
      const title = product?.title ?? 'Produto'
      const cur = productMap.get(o.productId) ?? { title, count: 0, kz: 0 }
      cur.count += 1
      cur.kz += o.totalKz
      productMap.set(o.productId, cur)
    }
    const topProducts = Array.from(productMap.values()).sort((a, b) => b.kz - a.kz).slice(0, 5)

    const recentOrders = await db.order.findMany({
      where: { sellerId: user.id },
      orderBy: { createdAt: 'desc' },
      include: { product: { select: { title: true } } },
      take: 8,
    })

    const subscription = await getFreshSubscription(user.id)
    const me = await db.user.findUnique({ where: { id: user.id }, select: { balanceKz: true } })
    const productsCount = await db.product.count({ where: { sellerId: user.id } })
    const bumpsCount = await db.orderBump.count({
      where: { product: { sellerId: user.id } },
    })

    return Response.json({
      period,
      approvedKz,
      approvedCount: approved.length,
      pendingCount: pending.length,
      ordersCount: orders.length,
      series,
      topProducts,
      recentOrders: recentOrders.map((o) => ({
        id: o.id,
        number: o.number,
        productTitle: o.product.title,
        buyerName: o.buyerName,
        totalKz: o.totalKz,
        status: o.status,
        createdAt: o.createdAt,
      })),
      subscription,
      productsCount,
      bumpsCount,
      balanceKz: me?.balanceKz ?? 0,
    })
  } catch (err) {
    return handleRouteError(err)
  }
}
