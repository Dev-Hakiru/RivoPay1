// Fan-out central de notificacoes do produtor:
//   1. Linha na tabela Notification (sininho dentro da plataforma).
//   2. Web Push para todos os dispositivos com o RIVO instalado como app
//      (PWA na tela principal) — estilo notificacao de app de celular.
// O push e sempre best-effort: se a tabela/subscricoes falharem, a linha
// in-app continua a ser criada e o fluxo de negocios nunca e interrompido.
import { db } from '@/lib/db'
import { sendPushToUser } from '@/lib/push'

export type NotifyInput = {
  userId: string
  title: string
  body?: string | null
  kind?: string // INFO | ORDER | SUBSCRIPTION | ALERT
  // URL relativa aberta quando o produtor toca na notificacao.
  url?: string
}

export async function notifyUser(input: NotifyInput): Promise<void> {
  try {
    await db.notification.create({
      data: {
        userId: input.userId,
        title: input.title,
        body: input.body ?? null,
        kind: input.kind ?? 'INFO',
      },
    })
  } catch (e) {
    // Sem linha in-app nao faz sentido empurrar: loga e sai.
    console.error('[rivo:notify]', 'notification.create falhou:', e instanceof Error ? e.message : e)
    return
  }
  await sendPushToUser(input.userId, {
    title: input.title,
    body: input.body ?? '',
    url: input.url ?? '/',
    tag: input.kind ?? 'INFO',
  })
}

// Varios destinatarios de uma vez (ex.: todos os admins).
export async function notifyUsers(inputs: NotifyInput[]): Promise<void> {
  await Promise.all(inputs.map((i) => notifyUser(i)))
}
