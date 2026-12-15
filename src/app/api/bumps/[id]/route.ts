import { db } from '@/lib/db'
import { requireUser, handleRouteError, jsonError } from '@/lib/session'

type Ctx = { params: Promise<{ id: string }> }

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const user = await requireUser()
    const { id } = await params
    const bump = await db.orderBump.findUnique({ where: { id }, include: { product: true } })
    if (!bump || (bump.product.sellerId !== user.id && user.role !== 'ADMIN')) return jsonError('Order bump nao encontrado.', 404)

    const body = (await req.json()) as Record<string, unknown>
    const data: Record<string, unknown> = {}
    if (typeof body.title === 'string' && body.title.trim()) data.title = body.title.trim().slice(0, 160)
    if (typeof body.description === 'string') data.description = body.description.trim().slice(0, 600) || null
    if (body.priceKz !== undefined) {
      const p = Math.round(Number(body.priceKz) || 0)
      if (p <= 0) return jsonError('Preco invalido.')
      data.priceKz = p
    }
    if (body.active !== undefined) data.active = Boolean(body.active)
    if (typeof body.imageUrl === 'string' || body.imageUrl === null) {
      const v = body.imageUrl
      data.imageUrl =
        typeof v === 'string' && v
          ? v.startsWith('/api/files/')
            ? v.slice(0, 300)
            : v.startsWith('data:')
              ? v.slice(0, 7_000_000)
              : null
          : null
    }

    const updated = await db.orderBump.update({ where: { id }, data })
    return Response.json({ ok: true, bump: updated })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const user = await requireUser()
    const { id } = await params
    const bump = await db.orderBump.findUnique({ where: { id }, include: { product: true } })
    if (!bump || (bump.product.sellerId !== user.id && user.role !== 'ADMIN')) return jsonError('Order bump nao encontrado.', 404)
    await db.orderBump.delete({ where: { id } })
    return Response.json({ ok: true })
  } catch (err) {
    return handleRouteError(err)
  }
}
