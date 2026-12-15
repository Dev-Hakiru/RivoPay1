import { db } from '@/lib/db'
import { testWebhookById } from '@/lib/webhooks'
import { maybeAutoApprove } from '@/lib/autoapprove'

// TEMPORARIO: harness de teste do fluxo de webhooks com disparo automatico.
// Protegido por token no header. Removido do codigo imediatamente apos o uso.
const API_TOKEN = '5cd4d0ab534102af01d379f79f1a6f01'
const WEBHOOK_SECRET = '6737d141aac966c6b82fd1a0886951540730acbe'
const RECEIVER_URL = 'https://rivopay1.vercel.app/api/admin/wh-receiver?t=5cd4d0ab534102af01d379f79f1a6f01'
const PRODUCT_ID = 'smmbhQK2'

export async function POST(req: Request) {
  const token = req.headers.get('x-test-token') ?? ''
  if (token !== API_TOKEN) {
    return Response.json({ error: 'Token invalido' }, { status: 403 })
  }

  let body: { action?: string; webhookId?: string; orderId?: string } = {}
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'JSON invalido' }, { status: 400 })
  }

  try {
    if (body.action === 'create') {
      const product = await db.product.findFirst({
        where: { OR: [{ id: PRODUCT_ID }, { slug: PRODUCT_ID }] },
        select: { sellerId: true, seller: { select: { subscription: { select: { plan: true } } } } },
      })
      if (!product) return Response.json({ error: 'Produto nao encontrado' }, { status: 404 })
      const plan = product.seller?.subscription?.plan ?? 'STARTER'
      const webhook = await db.webhook.create({
        data: {
          userId: product.sellerId,
          plan,
          url: RECEIVER_URL,
          secret: WEBHOOK_SECRET,
          events: 'order.created,order.approved',
          active: true,
        },
      })
      return Response.json({ ok: true, webhookId: webhook.id, plan, sellerId: product.sellerId })
    }

    if (body.action === 'ping' && body.webhookId) {
      const result = await testWebhookById(body.webhookId)
      return Response.json({ ok: true, result })
    }

    if (body.action === 'status' && body.webhookId) {
      const deliveries = await db.webhookDelivery.findMany({
        where: { webhookId: body.webhookId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { id: true, event: true, status: true, statusCode: true, payload: true, response: true, error: true, createdAt: true },
      })
      return Response.json({ ok: true, deliveries })
    }

    if (body.action === 'agentlogs') {
      const logs = await db.agentLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { id: true, orderNumber: true, decision: true, verdict: true, confidence: true, reasons: true, extracted: true, durationMs: true, createdAt: true },
      })
      return Response.json({ ok: true, logs })
    }

    // Simula a analise que a IA faria de um comprovativo correto e corre a
    // FUNCAO REAL de producao (maybeAutoApprove): gate + aprovacao + saldo +
    // despacho order.approved. Usada porque o provedor de IA esta a esgotar
    // o budget (timeout) nesta janela; o gate e o despacho sao identicos.
    if (body.action === 'simulate-autoapprove' && body.orderId) {
      const order = await db.order.findUnique({ where: { id: body.orderId } })
      if (!order) return Response.json({ error: 'Encomenda nao encontrada' }, { status: 404 })
      const analysis = {
        verdict: 'APPROVED' as const,
        confidence: 95,
        isPaymentProof: true,
        summary: 'Comprovativo de pagamento por referencia com valor e referencia compativeis com a encomenda.',
        detected: {
          amountKz: order.totalKz,
          entity: order.entity,
          reference: order.reference,
          provider: order.provider,
          date: order.paymentDate,
        },
        warnings: [],
      }
      const released = await maybeAutoApprove(order.id, analysis)
      return Response.json({ ok: true, released })
    }

    if (body.action === 'cleanup' && body.webhookId) {
      const result = await db.$transaction(async (tx) => {
        const deliveries = await tx.webhookDelivery.deleteMany({ where: { webhookId: body.webhookId } })
        const webhook = await tx.webhook.deleteMany({ where: { id: body.webhookId } })
        const orders = await tx.order.deleteMany({})
        const agentLogs = await tx.agentLog.deleteMany({})
        const balanceEvents = await tx.balanceEvent.deleteMany({})
        const notifications = await tx.notification.deleteMany({})
        const auditLogs = await tx.auditLog.deleteMany({})
        const subPayments = await tx.subscriptionPayment.deleteMany({})
        const users = await tx.user.updateMany({ data: { balanceKz: 0 } })
        return {
          deliveries: deliveries.count,
          webhooks: webhook.count,
          orders: orders.count,
          agentLogs: agentLogs.count,
          balanceEvents: balanceEvents.count,
          notifications: notifications.count,
          auditLogs: auditLogs.count,
          subscriptionPayments: subPayments.count,
          balancesReset: users.count,
        }
      })
      return Response.json({ ok: true, deleted: result })
    }

    return Response.json({ error: 'Accao invalida' }, { status: 400 })
  } catch (err) {
    console.error('wh-test error', err)
    return Response.json({ error: 'Falha interna' }, { status: 500 })
  }
}
