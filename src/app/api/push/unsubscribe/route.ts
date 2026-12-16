import { requireUser, handleRouteError, jsonError } from '@/lib/session'
import { db } from '@/lib/db'
import { ensurePushTablesOnce } from '@/lib/push'

// Remove a subscricao do dispositivo atual (botao "Desativar neste
// dispositivo" no painel). So o dono da subscricao pode removê-la.
export async function POST(req: Request) {
  try {
    const user = await requireUser()
    const body = (await req.json().catch(() => ({}))) as { endpoint?: string }
    const endpoint = (body.endpoint ?? '').trim()
    if (!endpoint) return jsonError('Subscricao em falta.')
    await ensurePushTablesOnce()
    await db.pushSubscription.deleteMany({ where: { endpoint, userId: user.id } })
    return Response.json({ ok: true })
  } catch (err) {
    return handleRouteError(err)
  }
}
