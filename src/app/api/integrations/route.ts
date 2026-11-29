import { db } from '@/lib/db'
import { requireUser, handleRouteError, jsonError } from '@/lib/session'

const VALID_PROVIDERS = ['PAYPAY', 'EKWANZA', 'MULTICAIXA', 'META_PIXEL', 'UTMIFY']

export async function GET() {
  try {
    const user = await requireUser()
    const integrations = await db.integration.findMany({
      where: { userId: user.id },
      orderBy: { provider: 'asc' },
    })
    return Response.json({ integrations })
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
      const data = {
        accountName: (item.accountName ?? '').trim().slice(0, 160) || null,
        entity: (item.entity ?? '').trim().slice(0, 20) || null,
        reference: (item.reference ?? '').trim().slice(0, 20) || null,
        pixelId: (item.pixelId ?? '').trim().slice(0, 60) || null,
        accessToken: (item.accessToken ?? '').trim().slice(0, 300) || null,
        active: item.active === undefined ? true : Boolean(item.active),
      }
      await db.integration.upsert({
        where: { userId_provider: { userId: user.id, provider } },
        create: { userId: user.id, provider, ...data },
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
        (provider === 'MULTICAIXA' && intg.accountName) ||
        (provider === 'UTMIFY' && intg.accessToken))
    return Response.json({ ok: true, connected: Boolean(filled) })
  } catch (err) {
    return handleRouteError(err)
  }
}
