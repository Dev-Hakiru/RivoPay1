import { db } from '@/lib/db'
import { createSession, verifyPassword, jsonError, handleRouteError } from '@/lib/session'

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { email?: string; password?: string }
    const email = (body.email ?? '').trim().toLowerCase()
    const password = body.password ?? ''
    if (!email || !password) return jsonError('Preenche o email e a password.')

    const user = await db.user.findUnique({ where: { email } })
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return jsonError('Credenciais incorrectas.', 401)
    }
    await createSession(user.id)
    return Response.json({ ok: true, user: { id: user.id, name: user.name, email: user.email, role: user.role } })
  } catch (err) {
    return handleRouteError(err)
  }
}
