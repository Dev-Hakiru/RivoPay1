import { db } from '@/lib/db'
import { requireAdmin, handleRouteError } from '@/lib/session'

// Balance movement history for one producer (or all producers when no userId).
export async function GET(req: Request) {
  try {
    await requireAdmin()
    const userId = new URL(req.url).searchParams.get('userId')
    const events = await db.balanceEvent.findMany({
      where: userId ? { userId } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { user: { select: { name: true, email: true } } },
    })
    return Response.json({
      events: events.map((e) => ({
        id: e.id,
        userId: e.userId,
        userName: e.user.name,
        userEmail: e.user.email,
        amountKz: e.amountKz,
        balanceAfterKz: e.balanceAfterKz,
        kind: e.kind,
        note: e.note,
        orderNumber: e.orderNumber,
        byAdminName: e.byAdminName,
        createdAt: e.createdAt,
      })),
    })
  } catch (err) {
    return handleRouteError(err)
  }
}
