import { db } from '@/lib/db'
import {
  requireUser,
  handleRouteError,
  jsonError,
  getFreshSubscription,
  genReference,
  RIVO_ENTITY,
  PLAN_PRICES,
  notifyAdmins,
  audit,
} from '@/lib/session'

export async function GET() {
  try {
    const user = await requireUser()
    const subscription = await getFreshSubscription(user.id)
    const payments = await db.subscriptionPayment.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    })
    return Response.json({ subscription, payments })
  } catch (err) {
    return handleRouteError(err)
  }
}

// Producer pays the monthly plan: creates a reference payment for RIVO.
export async function POST(req: Request) {
  try {
    const user = await requireUser()
    const body = (await req.json()) as { plan?: string; provider?: string }
    const plan = (body.plan ?? '').toUpperCase()
    const provider = ['PAYPAY', 'EKWANZA', 'MULTICAIXA'].includes(body.provider ?? '')
      ? (body.provider as string)
      : 'PAYPAY'
    const amountKz = PLAN_PRICES[plan]
    if (!amountKz) return jsonError('Plano invalido. Escolhe Starter, Pro ou Business.')

    const payment = await db.subscriptionPayment.create({
      data: {
        userId: user.id,
        plan,
        amountKz,
        provider,
        entity: RIVO_ENTITY[provider] ?? '00100',
        reference: genReference(),
        status: 'PENDING',
      },
    })

    await notifyAdmins(
      'Novo pagamento de assinatura gerado',
      `${user.name} (${user.email}) gerou uma referencia para o plano ${plan}.`,
    )
    await audit(user.id, 'subscription.payment_created', { plan, amountKz })

    return Response.json({
      ok: true,
      payment: {
        id: payment.id,
        plan: payment.plan,
        amountKz: payment.amountKz,
        provider: payment.provider,
        entity: payment.entity,
        reference: payment.reference,
        status: payment.status,
        createdAt: payment.createdAt,
      },
    })
  } catch (err) {
    return handleRouteError(err)
  }
}
