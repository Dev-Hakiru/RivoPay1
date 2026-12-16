import { requireUser, handleRouteError } from '@/lib/session'
import { getVapidPublicKey } from '@/lib/push'

// Chave publica VAPID para o browser subscrever (PushManager).
// Requer sessao: so produtores/admins registam dispositivos para push.
export async function GET() {
  try {
    await requireUser()
    const publicKey = await getVapidPublicKey()
    return Response.json({ publicKey })
  } catch (err) {
    return handleRouteError(err)
  }
}
