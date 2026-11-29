import { destroySession, handleRouteError } from '@/lib/session'

export async function POST() {
  try {
    await destroySession()
    return Response.json({ ok: true })
  } catch (err) {
    return handleRouteError(err)
  }
}
