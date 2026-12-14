import { db } from '@/lib/db'

// TEMPORARIO: endpoint de limpeza total dos dados de actividade (encomendas,
// logs do agente, saldo, notificacoes, auditoria). Protegido por token unico
// enviado no header. Serah REMOVIDO do codigo imediatamente apos o uso.
const RESET_TOKEN = '228d7dd16d4f122df89c45028b10138e'

export async function POST(req: Request) {
  const token = req.headers.get('x-reset-token') ?? ''
  if (token !== RESET_TOKEN) {
    return Response.json({ error: 'Token invalido' }, { status: 403 })
  }

  try {
    const result = await db.$transaction(async (tx) => {
      const orders = await tx.order.deleteMany({})
      const agentLogs = await tx.agentLog.deleteMany({})
      const balanceEvents = await tx.balanceEvent.deleteMany({})
      const notifications = await tx.notification.deleteMany({})
      const auditLogs = await tx.auditLog.deleteMany({})
      const subPayments = await tx.subscriptionPayment.deleteMany({})
      const webhookDeliveries = await tx.webhookDelivery.deleteMany({})
      const users = await tx.user.updateMany({ data: { balanceKz: 0 } })
      return {
        orders: orders.count,
        agentLogs: agentLogs.count,
        balanceEvents: balanceEvents.count,
        notifications: notifications.count,
        auditLogs: auditLogs.count,
        subscriptionPayments: subPayments.count,
        webhookDeliveries: webhookDeliveries.count,
        balancesReset: users.count,
      }
    })

    return Response.json({ ok: true, deleted: result })
  } catch (err) {
    console.error('reset-data error', err)
    return Response.json({ error: 'Falha na limpeza' }, { status: 500 })
  }
}
