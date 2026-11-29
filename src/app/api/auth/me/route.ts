import { db } from '@/lib/db'
import { getSessionUser, getFreshSubscription, handleRouteError } from '@/lib/session'

export async function GET() {
  try {
    const user = await getSessionUser()
    if (!user) return Response.json({ user: null })
    const subscription = await getFreshSubscription(user.id)
    const unread = await db.notification.count({ where: { userId: user.id, read: false } })
    return Response.json({ user, subscription, unread })
  } catch (err) {
    return handleRouteError(err)
  }
}
