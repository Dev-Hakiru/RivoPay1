import { requireUser, handleRouteError, jsonError } from '@/lib/session'
import { db } from '@/lib/db'
import { ensurePushTablesOnce } from '@/lib/push'

type SubscribeBody = {
  endpoint?: string
  keys?: { p256dh?: string; auth?: string }
}

// Regista/atualiza o dispositivo atual (browser ou PWA instalado) para
// receber Web Push do produtor autenticado. Endpoint e unico: reabrir a
// plataforma e ativar de novo faz upsert, nunca duplica.
export async function POST(req: Request) {
  try {
    const user = await requireUser()
    const body = (await req.json().catch(() => ({}))) as SubscribeBody
    const endpoint = (body.endpoint ?? '').trim()
    const p256dh = (body.keys?.p256dh ?? '').trim()
    const auth = (body.keys?.auth ?? '').trim()
    if (!/^https:\/\/.+/.test(endpoint) || !p256dh || !auth) {
      return jsonError('Subscricao de notificacoes invalida.')
    }
    await ensurePushTablesOnce()
    const userAgent = req.headers.get('user-agent')?.slice(0, 200) ?? null
    await db.pushSubscription.upsert({
      where: { endpoint },
      update: { userId: user.id, p256dh, auth, userAgent },
      create: { userId: user.id, endpoint, p256dh, auth, userAgent },
    })
    return Response.json({ ok: true })
  } catch (err) {
    return handleRouteError(err)
  }
}
