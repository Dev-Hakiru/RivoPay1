import { db } from '@/lib/db'
import { requireUser, handleRouteError, jsonError, audit, notifyAdmins } from '@/lib/session'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const user = await requireUser()
    const { id } = await params
    const order = await db.order.findUnique({
      where: { id },
      include: {
        product: { select: { title: true } },
        seller: { select: { name: true, email: true } },
      },
    })
    if (!order) return jsonError('Encomenda nao encontrada.', 404)
    if (order.sellerId !== user.id && user.role !== 'ADMIN') return jsonError('Sem permissao.', 403)
    return Response.json({ order })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const user = await requireUser()
    const { id } = await params
    const order = await db.order.findUnique({
      where: { id },
      include: { product: { select: { title: true } } },
    })
    if (!order) return jsonError('Encomenda nao encontrada.', 404)
    if (order.sellerId !== user.id && user.role !== 'ADMIN') return jsonError('Sem permissao.', 403)

    const body = (await req.json()) as { action?: string; reason?: string }
    if (body.action === 'approve') {
      const updated = await db.order.update({
        where: { id },
        data: { status: 'APPROVED', reviewedAt: new Date(), rejectReason: null },
      })
      await audit(user.id, 'order.approved', { orderNumber: order.number })
      if (user.role === 'ADMIN' && order.sellerId !== user.id) {
        await db.notification.create({
          data: {
            userId: order.sellerId,
            title: `Encomenda #${order.number} aprovada pelo suporte`,
            body: `O pagamento de ${order.product.title} foi confirmado pela equipa RIVO.`,
            kind: 'ORDER',
          },
        })
      }
      return Response.json({ ok: true, order: updated })
    }
    if (body.action === 'reject') {
      const reason = (body.reason ?? '').trim().slice(0, 300) || 'Pagamento nao confirmado.'
      const updated = await db.order.update({
        where: { id },
        data: { status: 'REJECTED', reviewedAt: new Date(), rejectReason: reason },
      })
      await audit(user.id, 'order.rejected', { orderNumber: order.number, reason })
      if (user.role === 'ADMIN' && order.sellerId !== user.id) {
        await db.notification.create({
          data: {
            userId: order.sellerId,
            title: `Encomenda #${order.number} nao confirmada`,
            body: reason,
            kind: 'ORDER',
          },
        })
      }
      return Response.json({ ok: true, order: updated })
    }
    if (body.action === 'reset') {
      const updated = await db.order.update({
        where: { id },
        data: { status: 'PROOF_SENT', reviewedAt: null, rejectReason: null },
      })
      await audit(user.id, 'order.reset', { orderNumber: order.number })
      return Response.json({ ok: true, order: updated })
    }
    return jsonError('Accao invalida.')
  } catch (err) {
    return handleRouteError(err)
  }
}
