import { db } from '@/lib/db'
import { createSession, verifyPassword, jsonError, handleRouteError } from '@/lib/session'
import { rateLimit, clientIp } from '@/lib/ratelimit'

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { email?: string; password?: string }
    const email = (body.email ?? '').trim().toLowerCase()
    const password = body.password ?? ''
    if (!email || !password) return jsonError('Preenche o email e a password.')

    // 🔒 SEGURANÇA [VULN-BRUTE]: 6 tentativas por email+IP a cada 5 minutos —
    // abranda força-bruta de passwords (CWE-307). Erro genérico para não
    // revelar se o email existe (CWE-204).
    if (!rateLimit(`login:${email}:${clientIp(req)}`, 6, 5 * 60_000)) {
      return jsonError('Demasiadas tentativas. Espera alguns minutos e tenta de novo.', 429)
    }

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
