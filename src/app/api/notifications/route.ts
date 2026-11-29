import { db } from '@/lib/db'
import { requireUser, handleRouteError } from '@/lib/session'

export async function GET() {
  try {
    const user = await requireUser()
    const notifications = await db.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
    const unread = notifications.filter((n) => !n.read).length
    return Response.json({ notifications, unread })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function PATCH() {
  try {
    const user = await requireUser()
    await db.notification.updateMany({ where: { userId: user.id, read: false }, data: { read: true } })
    return Response.json({ ok: true })
  } catch (err) {
    return handleRouteError(err)
  }
}
