import { db } from '@/lib/db'
import { requireUser, handleRouteError, jsonError, hashPassword, verifyPassword, getFreshSubscription } from '@/lib/session'

export async function GET() {
  try {
    const user = await requireUser()
    const sub = await getFreshSubscription(user.id)
    const payments = await db.subscriptionPayment.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 12,
    })
    return Response.json({
      profile: { id: user.id, name: user.name, email: user.email, phone: user.phone, autoApproveAI: user.autoApproveAI },
      subscription: sub,
      payments,
    })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function PUT(req: Request) {
  try {
    const user = await requireUser()
    const body = (await req.json()) as {
      name?: string
      phone?: string
      autoApproveAI?: boolean
      currentPassword?: string
      newPassword?: string
    }

    const data: Record<string, unknown> = {}
    if (typeof body.name === 'string' && body.name.trim().length >= 2) data.name = body.name.trim().slice(0, 160)
    if (typeof body.phone === 'string') data.phone = body.phone.trim().slice(0, 40) || null
    if (typeof body.autoApproveAI === 'boolean') data.autoApproveAI = body.autoApproveAI

    if (body.newPassword) {
      if ((body.newPassword ?? '').length < 6) return jsonError('A nova password deve ter pelo menos 6 caracteres.')
      const full = await db.user.findUnique({ where: { id: user.id } })
      if (!full || !verifyPassword(body.currentPassword ?? '', full.passwordHash)) {
        return jsonError('Password actual incorrecta.')
      }
      data.passwordHash = hashPassword(body.newPassword)
    }

    const updated = await db.user.update({ where: { id: user.id }, data })
    return Response.json({
      ok: true,
      profile: { id: updated.id, name: updated.name, email: updated.email, phone: updated.phone, autoApproveAI: updated.autoApproveAI },
    })
  } catch (err) {
    return handleRouteError(err)
  }
}
