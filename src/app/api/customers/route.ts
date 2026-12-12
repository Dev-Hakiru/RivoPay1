import { db } from '@/lib/db'
import { requireUser, handleRouteError } from '@/lib/session'

export async function GET(req: Request) {
  try {
    const user = await requireUser()
    const scopeAll = new URL(req.url).searchParams.get('scope') === 'all' && user.role === 'ADMIN'
    const orders = await db.order.findMany({
      where: scopeAll ? {} : { sellerId: user.id },
      orderBy: { createdAt: 'desc' },
      // 🔒 SEGURANÇA [A10]: limite duro — sem take, um produtor com muitas
      // encomendas rebentava a memória da função serverless (CWE-400).
      take: 5000,
    })

    const map = new Map<string, {
      email: string
      name: string
      phone: string | null
      ordersCount: number
      approvedCount: number
      totalKz: number
      lastOrderAt: Date
    }>()

    for (const o of orders) {
      const cur = map.get(o.buyerEmail)
      if (!cur) {
        map.set(o.buyerEmail, {
          email: o.buyerEmail,
          name: o.buyerName,
          phone: o.buyerPhone,
          ordersCount: 1,
          approvedCount: o.status === 'APPROVED' ? 1 : 0,
          totalKz: o.status === 'APPROVED' ? o.totalKz : 0,
          lastOrderAt: o.createdAt,
        })
      } else {
        cur.ordersCount += 1
        if (o.status === 'APPROVED') {
          cur.approvedCount += 1
          cur.totalKz += o.totalKz
        }
        if (o.createdAt.getTime() > cur.lastOrderAt.getTime()) {
          cur.lastOrderAt = o.createdAt
          cur.name = o.buyerName
          cur.phone = o.buyerPhone
        }
      }
    }

    const customers = Array.from(map.values()).sort((a, b) => b.totalKz - a.totalKz)
    return Response.json({ customers })
  } catch (err) {
    return handleRouteError(err)
  }
}
