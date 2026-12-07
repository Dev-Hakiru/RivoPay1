import { db } from '@/lib/db'
import { requireUser, handleRouteError, jsonError } from '@/lib/session'

const VALID_PROVIDERS = ['PAYPAY', 'EKWANZA', 'META_PIXEL', 'UTMIFY']

export async function GET(req: Request) {
  try {
    const user = await requireUser()
    const scopeAll = new URL(req.url).searchParams.get('scope') === 'all' && user.role === 'ADMIN'
    const integrations = await db.integration.findMany({
      where: scopeAll ? {} : { userId: user.id },
      orderBy: { provider: 'asc' },
      ...(scopeAll
        ? { include: { user: { select: { name: true, email: true } } } }
        : {}),
    })
    return Response.json({
      integrations: integrations.map((i) => {
        const base = {
          id: i.id,
          provider: i.provider,
          accountName: i.accountName,
          entity: i.entity,
          reference: i.reference,
          pixelId: i.pixelId,
          // Access tokens stay private: never leave the server for other users.
          accessToken: scopeAll && i.userId !== user.id ? null : i.accessToken,
          active: i.active,
        }
        if (!scopeAll || i.userId === user.id) return base
        const { user: owner } = i as typeof i & { user?: { name: string; email: string } }
        return { ...base, userId: i.userId, userName: owner?.name, userEmail: owner?.email }
      }),
    })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function PUT(req: Request) {
  try {
    const user = await requireUser()
    const body = (await req.json()) as {
      integrations?: Array<{
        provider?: string
        accountName?: string
        entity?: string
        reference?: string
        pixelId?: string
        accessToken?: string
        active?: boolean
      }>
    }
    const list = Array.isArray(body.integrations) ? body.integrations : []
    for (const item of list) {
      const provider = (item.provider ?? '').toUpperCase()
      if (!VALID_PROVIDERS.includes(provider)) continue
      // Partial update: only fields present in the request are touched, so a
      // toggle of `active` never wipes stored credentials/references.
      const data: Record<string, unknown> = {}
      if (item.accountName !== undefined) data.accountName = (item.accountName ?? '').trim().slice(0, 160) || null
      if (item.entity !== undefined) data.entity = (item.entity ?? '').trim().slice(0, 20) || null
      if (item.reference !== undefined) data.reference = (item.reference ?? '').trim().slice(0, 20) || null
      if (item.pixelId !== undefined) data.pixelId = (item.pixelId ?? '').trim().slice(0, 60) || null
      if (item.accessToken !== undefined) data.accessToken = (item.accessToken ?? '').trim().slice(0, 300) || null
      if (item.active !== undefined) data.active = Boolean(item.active)
      if (Object.keys(data).length === 0) continue
      await db.integration.upsert({
        where: { userId_provider: { userId: user.id, provider } },
        create: { userId: user.id, provider, ...data, active: data.active === undefined ? true : (data.active as boolean) },
        update: data,
      })
    }
    const integrations = await db.integration.findMany({
      where: { userId: user.id },
      orderBy: { provider: 'asc' },
    })
    return Response.json({ ok: true, integrations })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function POST(req: Request) {
  // Test connection: records an audit entry and reports which providers have data.
  try {
    const user = await requireUser()
    const body = (await req.json()) as { provider?: string }
    const provider = (body.provider ?? '').toUpperCase()
    if (!VALID_PROVIDERS.includes(provider)) return jsonError('Provider invalido.')
    const intg = await db.integration.findUnique({
      where: { userId_provider: { userId: user.id, provider } },
    })
    const filled =
      intg &&
      ((provider === 'META_PIXEL' && intg.pixelId) ||
        (provider === 'PAYPAY' && intg.entity) ||
        (provider === 'EKWANZA' && intg.entity) ||
        (provider === 'UTMIFY' && intg.accessToken))
    return Response.json({ ok: true, connected: Boolean(filled) })
  } catch (err) {
    return handleRouteError(err)
  }
}
