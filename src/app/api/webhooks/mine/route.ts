import { db } from '@/lib/db'
import { requireUser, handleRouteError, jsonError } from '@/lib/session'
import { testWebhookById, assertSafeWebhookUrl } from '@/lib/webhooks'

// Producer-owned webhook endpoints (Integracoes tab).
// Unlike the admin plan-level webhooks (/api/webhooks), these belong to a
// single producer (Webhook.userId) and only receive that producer's orders.
const VALID_EVENTS = ['order.created', 'order.approved']

function normalizeEvents(raw: unknown): string {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : []
  const clean = list
    .map((e) => String(e).trim())
    .filter((e) => VALID_EVENTS.includes(e))
  return (clean.length > 0 ? Array.from(new Set(clean)) : VALID_EVENTS).join(',')
}

export async function GET() {
  try {
    const user = await requireUser()
    const webhooks = await db.webhook.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      include: { deliveries: { orderBy: { createdAt: 'desc' }, take: 5 } },
    })
    return Response.json({
      webhooks: webhooks.map((w) => ({
        id: w.id,
        url: w.url,
        secret: w.secret,
        events: w.events.split(',').map((e) => e.trim()).filter(Boolean),
        active: w.active,
        createdAt: w.createdAt,
        lastDeliveries: w.deliveries.map((d) => ({
          id: d.id,
          event: d.event,
          status: d.status,
          statusCode: d.statusCode,
          error: d.error,
          createdAt: d.createdAt,
        })),
      })),
    })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser()
    const body = (await req.json()) as {
      action?: string
      id?: string
      url?: string
      secret?: string
      events?: unknown
    }

    // Test delivery for one of my endpoints (ownership checked).
    if (body.action === 'test') {
      const id = body.id ?? ''
      const hook = await db.webhook.findUnique({ where: { id } })
      if (!hook || hook.userId !== user.id) return jsonError('Webhook nao encontrado.', 404)
      const result = await testWebhookById(id)
      return Response.json({ ok: result.ok, statusCode: result.statusCode, error: result.error })
    }

    const url = (body.url ?? '').trim()
    if (!/^https:\/\/.+/.test(url)) return jsonError('O endpoint deve ser um URL HTTPS valido.')
    // 🔒 SEGURANÇA [VULN-SSRF]: falha cedo no registo (localhost, IPs privados,
    // link-local/IMDS, credenciais na URL) — não apenas no momento do despacho.
    try {
      assertSafeWebhookUrl(url)
    } catch {
      return jsonError('URL nao permitido: apenas hosts publicos em HTTPS.')
    }
    const count = await db.webhook.count({ where: { userId: user.id } })
    if (count >= 5) return jsonError('Limite de 5 webhooks por produtor atingido.')
    const sub = await db.subscription.findUnique({
      where: { userId: user.id },
      select: { plan: true },
    })
    const webhook = await db.webhook.create({
      data: {
        userId: user.id,
        plan: sub?.plan ?? 'PRODUCER',
        url: url.slice(0, 500),
        secret: (body.secret ?? '').trim().slice(0, 200) || null,
        events: normalizeEvents(body.events),
      },
    })
    return Response.json({ ok: true, webhook })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireUser()
    const body = (await req.json()) as { id?: string; url?: string; secret?: string; events?: unknown; active?: boolean }
    const id = body.id ?? ''
    const hook = await db.webhook.findUnique({ where: { id } })
    if (!hook || hook.userId !== user.id) return jsonError('Webhook nao encontrado.', 404)
    const data: Record<string, unknown> = {}
    if (typeof body.url === 'string') {
      if (!/^https:\/\/.+/.test(body.url.trim())) return jsonError('O endpoint deve ser um URL HTTPS valido.')
      // 🔒 SEGURANÇA [VULN-SSRF]: fail-fast também na actualização.
      try {
        assertSafeWebhookUrl(body.url.trim())
      } catch {
        return jsonError('URL nao permitido: apenas hosts publicos em HTTPS.')
      }
      data.url = body.url.trim().slice(0, 500)
    }
    if (typeof body.secret === 'string') data.secret = body.secret.trim().slice(0, 200) || null
    if (body.events !== undefined) data.events = normalizeEvents(body.events)
    if (body.active !== undefined) data.active = Boolean(body.active)
    const webhook = await db.webhook.update({ where: { id }, data })
    return Response.json({ ok: true, webhook })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireUser()
    const id = new URL(req.url).searchParams.get('id') ?? ''
    const hook = await db.webhook.findUnique({ where: { id } })
    if (!hook || hook.userId !== user.id) return jsonError('Webhook nao encontrado.', 404)
    await db.webhook.delete({ where: { id } })
    return Response.json({ ok: true })
  } catch (err) {
    return handleRouteError(err)
  }
}
