import { db } from '@/lib/db'
import {
  requireAdmin,
  handleRouteError,
  jsonError,
  audit,
  activateSubscription,
  notifyAdmins,
  getFreshSubscription,
} from '@/lib/session'
import { dispatchWebhooks, testWebhookById } from '@/lib/webhooks'
import { applyBalanceChange } from '@/lib/balance'

// Big admin overview: sellers, subscriptions, plan revenue, reports, audit logs, webhooks.
export async function GET() {
  try {
    await requireAdmin()

    const sellers = await db.user.findMany({
      where: { role: 'PRODUCER' },
      orderBy: { createdAt: 'desc' },
      include: { subscription: true },
    })

    const sellerIds = sellers.map((s) => s.id)
    const orderAgg = await db.order.groupBy({
      by: ['sellerId'],
      where: { sellerId: { in: sellerIds }, status: 'APPROVED' },
      _count: { id: true },
      _sum: { totalKz: true },
    })
    const productCounts = await db.product.groupBy({
      by: ['sellerId'],
      where: { sellerId: { in: sellerIds } },
      _count: { id: true },
    })

    const subPayments = await db.subscriptionPayment.findMany({
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { name: true, email: true } } },
      take: 200,
    })

    const approvedPlanRevenue = subPayments
      .filter((p) => p.status === 'APPROVED')
      .reduce((acc, p) => acc + p.amountKz, 0)

    const revenueByPlanMap = new Map<string, { plan: string; kz: number; count: number }>()
    for (const p of subPayments.filter((p) => p.status === 'APPROVED')) {
      const cur = revenueByPlanMap.get(p.plan) ?? { plan: p.plan, kz: 0, count: 0 }
      cur.kz += p.amountKz
      cur.count += 1
      revenueByPlanMap.set(p.plan, cur)
    }

    const ordersByDayMap = new Map<string, number>()
    for (let i = 13; i >= 0; i--) {
      ordersByDayMap.set(new Date(Date.now() - i * 24 * 3600 * 1000).toISOString().slice(0, 10), 0)
    }
    const recentOrders = await db.order.findMany({
      where: { createdAt: { gte: new Date(Date.now() - 14 * 24 * 3600 * 1000) } },
      select: { createdAt: true },
    })
    for (const o of recentOrders) {
      const key = o.createdAt.toISOString().slice(0, 10)
      ordersByDayMap.set(key, (ordersByDayMap.get(key) ?? 0) + 1)
    }

    const audits = await db.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 60,
      include: { actor: { select: { name: true, email: true } } },
    })

    const webhooks = await db.webhook.findMany({ orderBy: { plan: 'asc' } })

    const balanceEvents = await db.balanceEvent.findMany({
      orderBy: { createdAt: 'desc' },
      take: 80,
      include: { user: { select: { name: true, email: true } } },
    })

    const activeSubs = sellers.filter((s) => s.subscription?.status === 'ACTIVE').length
    const trialSubs = sellers.filter((s) => s.subscription?.status === 'TRIALING').length
    const expiredSubs = sellers.filter((s) => s.subscription?.status === 'EXPIRED').length
    const paidConversions = subPayments.filter((p) => p.status === 'APPROVED').map((p) => p.userId)
    const convertedUsers = new Set(paidConversions).size

    const totals = await db.order.aggregate({
      _count: { id: true },
      _sum: { totalKz: true },
    })
    const approvedTotals = await db.order.aggregate({
      where: { status: 'APPROVED' },
      _count: { id: true },
      _sum: { totalKz: true },
    })

    return Response.json({
      sellers: sellers.map((s) => {
        const agg = orderAgg.find((a) => a.sellerId === s.id)
        const pc = productCounts.find((p) => p.sellerId === s.id)
        return {
          id: s.id,
          name: s.name,
          email: s.email,
          createdAt: s.createdAt,
          subscription: s.subscription,
          productsCount: pc?._count.id ?? 0,
          approvedOrders: agg?._count.id ?? 0,
          approvedKz: agg?._sum.totalKz ?? 0,
          balanceKz: s.balanceKz,
        }
      }),
      subPayments: subPayments.map((p) => ({
        id: p.id,
        userId: p.userId,
        userName: p.user.name,
        userEmail: p.user.email,
        plan: p.plan,
        amountKz: p.amountKz,
        provider: p.provider,
        entity: p.entity,
        reference: p.reference,
        proofName: p.proofName,
        proofUrl: p.proofUrl,
        status: p.status,
        createdAt: p.createdAt,
        reviewedAt: p.reviewedAt,
      })),
      stats: {
        sellers: sellers.length,
        activeSubs,
        trialSubs,
        expiredSubs,
        convertedUsers,
        planRevenueKz: approvedPlanRevenue,
        ordersCount: totals._count.id,
        ordersApproved: approvedTotals._count.id,
        gmvKz: approvedTotals._sum.totalKz ?? 0,
        producersBalanceKz: sellers.reduce((acc, s) => acc + s.balanceKz, 0),
      },
      reports: {
        revenueByPlan: Array.from(revenueByPlanMap.values()).sort((a, b) => b.kz - a.kz),
        ordersByDay: Array.from(ordersByDayMap.entries()).map(([date, count]) => ({ date, count })),
      },
      audits: audits.map((a) => ({
        id: a.id,
        action: a.action,
        meta: a.meta,
        actorName: a.actor?.name ?? 'sistema',
        createdAt: a.createdAt,
      })),
      webhooks,
      balanceEvents: balanceEvents.map((e) => ({
        id: e.id,
        userId: e.userId,
        userName: e.user.name,
        userEmail: e.user.email,
        amountKz: e.amountKz,
        balanceAfterKz: e.balanceAfterKz,
        kind: e.kind,
        note: e.note,
        orderNumber: e.orderNumber,
        byAdminName: e.byAdminName,
        createdAt: e.createdAt,
      })),
    })
  } catch (err) {
    return handleRouteError(err)
  }
}

type AdminAction = {
  action?: string
  userId?: string
  paymentId?: string
  webhookId?: string
  plan?: string
  days?: number
  amountKz?: number
  note?: string
}

export async function POST(req: Request) {
  try {
    const admin = await requireAdmin()
    const body = (await req.json()) as AdminAction

    if (body.action === 'activate' && body.userId) {
      const target = await db.user.findUnique({ where: { id: body.userId }, include: { subscription: true } })
      if (!target) return jsonError('Vendedor nao encontrado.', 404)
      const plan =
        target.subscription && ['STARTER', 'PRO', 'BUSINESS'].includes(target.subscription.plan)
          ? target.subscription.plan
          : 'STARTER'
      const sub = await activateSubscription(target.id, plan, 30)
      await audit(admin.id, 'subscription.manual_activate', { userId: target.id, plan })
      await db.notification.create({
        data: {
          userId: target.id,
          title: 'Assinatura activada por 30 dias',
          body: 'A equipa RIVO activou manualmente a tua assinatura. Boas vendas.',
          kind: 'SUBSCRIPTION',
        },
      })
      return Response.json({ ok: true, subscription: sub })
    }

    // Admin changes a producer's plan directly (plan + duration in days, 36500 = unlimited).
    if (body.action === 'setPlan' && body.userId) {
      const target = await db.user.findUnique({ where: { id: body.userId }, include: { subscription: true } })
      if (!target) return jsonError('Vendedor nao encontrado.', 404)
      if (target.role !== 'PRODUCER') return jsonError('So podes alterar o plano de produtores.', 400)
      const plan = ['TRIAL', 'STARTER', 'PRO', 'BUSINESS'].includes(body.plan ?? '') ? body.plan! : 'STARTER'
      const days = Math.min(36500, Math.max(1, Math.round(Number(body.days) || 30)))
      const expiresAt = new Date(Date.now() + days * 24 * 3600 * 1000)
      const subData =
        plan === 'TRIAL'
          ? ({ plan, status: 'TRIALING', startedAt: new Date(), expiresAt } as const)
          : ({ plan, status: 'ACTIVE', startedAt: new Date(), expiresAt } as const)
      const sub = target.subscription
        ? await db.subscription.update({ where: { id: target.subscription.id }, data: subData })
        : await db.subscription.create({ data: { userId: target.id, ...subData } })
      await audit(admin.id, 'subscription.plan_changed', { userId: target.id, plan, days })
      await db.notification.create({
        data: {
          userId: target.id,
          title: plan === 'TRIAL' ? 'Plano Trial activado pela equipa RIVO' : `Plano ${plan} activado pela equipa RIVO`,
          body:
            days >= 36500
              ? 'A equipa RIVO definiu o teu plano. Validade: ilimitada.'
              : `A equipa RIVO definiu o teu plano. Validade: ${days} dias.`,
          kind: 'SUBSCRIPTION',
        },
      })
      return Response.json({ ok: true, subscription: sub })
    }

    if (body.action === 'approveSubPayment' && body.paymentId) {
      const payment = await db.subscriptionPayment.findUnique({ where: { id: body.paymentId } })
      if (!payment) return jsonError('Pagamento nao encontrado.', 404)
      if (payment.status !== 'PENDING') return jsonError('Este pagamento ja foi revisto.')
      await db.subscriptionPayment.update({
        where: { id: payment.id },
        data: { status: 'APPROVED', reviewedAt: new Date() },
      })
      const sub = await activateSubscription(payment.userId, payment.plan, 30)
      await audit(admin.id, 'subscription.payment_approved', { paymentId: payment.id, plan: payment.plan })
      await db.notification.create({
        data: {
          userId: payment.userId,
          title: 'Pagamento de assinatura aprovado',
          body: `O teu plano ${payment.plan} esta activo por 30 dias.`,
          kind: 'SUBSCRIPTION',
        },
      })

      // Real webhook dispatch for subscription approvals.
      const user = await db.user.findUnique({ where: { id: payment.userId }, select: { name: true, email: true } })
      const hookResults = await dispatchWebhooks('subscription.approved', payment.plan, {
        subscription: {
          plan: payment.plan,
          amountKz: payment.amountKz,
          provider: payment.provider,
          entity: payment.entity,
          reference: payment.reference,
          status: 'ACTIVE',
          expiresAt: sub.expiresAt,
        },
        user: { id: payment.userId, name: user?.name, email: user?.email },
      }).catch(() => [])
      await audit(admin.id, 'subscription.webhooks_fired', {
        plan: payment.plan,
        webhooks: hookResults.map((r) => ({ ok: r.ok, status: r.statusCode })),
      })

      return Response.json({ ok: true, subscription: sub, integrations: { webhooks: hookResults } })
    }

    if (body.action === 'rejectSubPayment' && body.paymentId) {
      const payment = await db.subscriptionPayment.findUnique({ where: { id: body.paymentId } })
      if (!payment) return jsonError('Pagamento nao encontrado.', 404)
      if (payment.status !== 'PENDING') return jsonError('Este pagamento ja foi revisto.')
      await db.subscriptionPayment.update({
        where: { id: payment.id },
        data: { status: 'REJECTED', reviewedAt: new Date() },
      })
      await audit(admin.id, 'subscription.payment_rejected', { paymentId: payment.id })
      return Response.json({ ok: true })
    }

    if (body.action === 'testWebhook' && body.webhookId) {
      const hook = await db.webhook.findUnique({ where: { id: body.webhookId } })
      if (!hook) return jsonError('Webhook nao encontrado.', 404)
      const result = await testWebhookById(hook.id).catch((e) => ({
        webhookId: hook.id,
        url: hook.url,
        ok: false,
        statusCode: null as number | null,
        error: e instanceof Error ? e.message : String(e),
        deliveryId: '',
      }))
      await audit(admin.id, 'webhook.test', { plan: hook.plan, url: hook.url, ok: result.ok, status: result.statusCode })
      await notifyAdmins(
        result.ok ? 'Webhook testado com sucesso' : 'Falha no teste do webhook',
        `${hook.plan} -> ${hook.url} ${result.ok ? `HTTP ${result.statusCode}` : result.error ?? 'erro'}`,
        'ALERT',
      )
      return Response.json({ ok: true, tested: true, result })
    }

    if (body.action === 'testPixel') {
      await audit(admin.id, 'pixel.test', {})
      await notifyAdmins('Pixel testado', 'Evento tecnico Meta Pixel/CAPI e UTMify registado.', 'ALERT')
      return Response.json({ ok: true, tested: true })
    }

    // Admin adds/removes balance (Kwanzas) on a producer account.
    if (body.action === 'addBalance' && body.userId) {
      const target = await db.user.findUnique({ where: { id: body.userId } })
      if (!target) return jsonError('Vendedor nao encontrado.', 404)
      if (target.role !== 'PRODUCER') return jsonError('So podes ajustar o saldo de produtores.', 400)
      const amount = Math.trunc(Number(body.amountKz))
      if (!Number.isFinite(amount) || amount === 0) return jsonError('Valor invalido: indica um valor em Kwanzas diferente de zero.')
      if (Math.abs(amount) > 100_000_000) return jsonError('Valor demasiado alto (maximo 100.000.000 Kz por ajuste).')
      if (amount < 0 && target.balanceKz + amount < 0) return jsonError('O produtor nao tem saldo suficiente para remover esse valor.')
      const event = await applyBalanceChange({
        userId: target.id,
        amountKz: amount,
        kind: 'ADMIN_ADJUST',
        note: body.note ?? null,
        byAdminName: admin.name,
      })
      await audit(admin.id, 'balance.admin_adjust', {
        userId: target.id,
        amountKz: amount,
        note: body.note ?? null,
        balanceAfterKz: event?.balanceAfterKz ?? null,
      })
      return Response.json({ ok: true, event, balanceKz: event?.balanceAfterKz ?? target.balanceKz })
    }

    return jsonError('Accao invalida.')
  } catch (err) {
    return handleRouteError(err)
  }
}
