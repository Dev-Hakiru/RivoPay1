import { db } from '@/lib/db'
import { requireAdmin, handleRouteError, jsonError, audit } from '@/lib/session'

const VALID_PLANS = ['STARTER', 'PRO', 'BUSINESS']

export async function GET() {
  try {
    await requireAdmin()
    const webhooks = await db.webhook.findMany({ orderBy: { plan: 'asc' } })
    const deliveries = await db.webhookDelivery.findMany({
      orderBy: { createdAt: 'desc' },
      take: 60,
      include: { webhook: { select: { plan: true, url: true } } },
    })
    return Response.json({ webhooks, deliveries })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function POST(req: Request) {
  try {
    const admin = await requireAdmin()
    const body = (await req.json()) as {
      plan?: string
      url?: string
      secret?: string
      events?: string
    }
    const plan = (body.plan ?? '').toUpperCase()
    const url = (body.url ?? '').trim()
    if (!VALID_PLANS.includes(plan)) return jsonError('Plano invalido.')
    if (!/^https:\/\/.+/.test(url)) return jsonError('O endpoint deve ser um URL HTTPS valido.')
    const webhook = await db.webhook.create({
      data: {
        plan,
        url: url.slice(0, 500),
        secret: (body.secret ?? '').trim().slice(0, 200) || null,
        events: (body.events ?? 'order.approved,subscription.approved').slice(0, 300),
      },
    })
    await audit(admin.id, 'webhook.created', { plan })
    return Response.json({ ok: true, webhook })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function PATCH(req: Request) {
  try {
    const admin = await requireAdmin()
    const body = (await req.json()) as {
      id?: string
      url?: string
      secret?: string
      events?: string
      active?: boolean
    }
    const id = body.id ?? ''
    const hook = await db.webhook.findUnique({ where: { id } })
    if (!hook) return jsonError('Webhook nao encontrado.', 404)
    const data: Record<string, unknown> = {}
    if (typeof body.url === 'string') {
      if (!/^https:\/\/.+/.test(body.url.trim())) return jsonError('O endpoint deve ser um URL HTTPS valido.')
      data.url = body.url.trim().slice(0, 500)
    }
    if (typeof body.secret === 'string') data.secret = body.secret.trim().slice(0, 200) || null
    if (typeof body.events === 'string') data.events = body.events.slice(0, 300)
    if (body.active !== undefined) data.active = Boolean(body.active)
    const webhook = await db.webhook.update({ where: { id }, data })
    await audit(admin.id, 'webhook.updated', { plan: webhook.plan })
    return Response.json({ ok: true, webhook })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function DELETE(req: Request) {
  try {
    const admin = await requireAdmin()
    const id = new URL(req.url).searchParams.get('id') ?? ''
    const hook = await db.webhook.findUnique({ where: { id } })
    if (!hook) return jsonError('Webhook nao encontrado.', 404)
    await db.webhook.delete({ where: { id } })
    await audit(admin.id, 'webhook.deleted', { plan: hook.plan })
    return Response.json({ ok: true })
  } catch (err) {
    return handleRouteError(err)
  }
}
