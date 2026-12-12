import { db } from '@/lib/db'
import { createSession, hashPassword, jsonError, handleRouteError } from '@/lib/session'
import { rateLimit, clientIp } from '@/lib/ratelimit'

export async function POST(req: Request) {
  try {
    // 🔒 SEGURANÇA [VULN-BRUTE]: 3 registos por IP a cada 10 minutos — trava
    // spam de contas TRIAL e enchimento da base (Lei 3).
    if (!rateLimit(`register:${clientIp(req)}`, 3, 10 * 60_000)) {
      return jsonError('Demasiados registos deste endereço. Tenta mais tarde.', 429)
    }
    const body = (await req.json()) as {
      name?: string
      email?: string
      phone?: string
      password?: string
    }
    const name = (body.name ?? '').trim()
    const email = (body.email ?? '').trim().toLowerCase()
    const phone = (body.phone ?? '').trim() || null
    const password = body.password ?? ''

    if (name.length < 2) return jsonError('Indica o teu nome completo.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonError('Email invalido.')
    if (password.length < 6) return jsonError('A password deve ter pelo menos 6 caracteres.')

    const existing = await db.user.findUnique({ where: { email } })
    if (existing) return jsonError('Ja existe uma conta com este email.')

    const user = await db.user.create({
      data: {
        name,
        email,
        phone,
        passwordHash: hashPassword(password),
        role: 'PRODUCER',
        subscription: {
          create: {
            plan: 'TRIAL',
            status: 'TRIALING',
            expiresAt: new Date(Date.now() + 3 * 24 * 3600 * 1000),
          },
        },
        notifications: {
          create: {
            title: 'Bem-vindo a RIVO',
            body: 'O teu teste gratuito de 3 dias esta activo. Adiciona o teu primeiro produto e comeca a vender.',
            kind: 'INFO',
          },
        },
      },
    })

    await createSession(user.id)
    return Response.json({ ok: true, user: { id: user.id, name: user.name, email: user.email, role: user.role } })
  } catch (err) {
    return handleRouteError(err)
  }
}
