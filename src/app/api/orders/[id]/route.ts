import { db } from '@/lib/db'
import { requireUser, handleRouteError, jsonError, audit, notifyAdmins } from '@/lib/session'
import { dispatchWebhooks } from '@/lib/webhooks'
import { sendMetaPurchase, sendUtmifyConversion } from '@/lib/tracking'
import { applyBalanceChange } from '@/lib/balance'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const user = await requireUser()
    const { id } = await params
    const order = await db.order.findUnique({
      where: { id },
      include: {
        product: { select: { title: true } },
        seller: { select: { name: true, email: true } },
      },
    })
    if (!order) return jsonError('Encomenda nao encontrada.', 404)
    if (order.sellerId !== user.id && user.role !== 'ADMIN') return jsonError('Sem permissao.', 403)
    const { seller, ...rest } = order
    return Response.json({
      order: {
        ...rest,
        productTitle: order.product.title,
        sellerName: seller?.name ?? null,
        sellerEmail: seller?.email ?? null,
      },
    })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const user = await requireUser()
    const { id } = await params
    const order = await db.order.findUnique({
      where: { id },
      include: { product: { select: { title: true } } },
    })
    if (!order) return jsonError('Encomenda nao encontrada.', 404)
    if (order.sellerId !== user.id && user.role !== 'ADMIN') return jsonError('Sem permissao.', 403)

    const body = (await req.json()) as { action?: string; reason?: string }
    if (body.action === 'approve') {
      // 🔒 SEGURANÇA [VULN-RACE-1]: transição de estado ATÓMICA (updateMany com
      // guarda de estado no WHERE). Duas aprovações concorrentes: só a primeira
      // obtém count=1 e credita saldo/dispara integrações — a segunda é no-op
      // (previne crédito duplo e webhooks duplicados, CWE-367 / Lei 8).
      const moved = await db.order.updateMany({
        where: { id, status: { not: 'APPROVED' } },
        data: { status: 'APPROVED', reviewedAt: new Date(), rejectReason: null },
      })
      if (moved.count === 0) {
        const cur = await db.order.findUnique({ where: { id } })
        return Response.json({ ok: true, order: cur, alreadyApproved: true })
      }
      const updated = await db.order.findUnique({ where: { id } })
      await audit(user.id, 'order.approved', { orderNumber: order.number })
      // Saldo: credita o total da venda no produtor (so na primeira aprovacao).
      await applyBalanceChange({
        userId: order.sellerId,
        amountKz: order.totalKz,
        kind: 'SALE',
        orderNumber: order.number,
        note: order.product.title,
      }).catch((e) => console.error('[rivo:balance]', e))
      if (user.role === 'ADMIN' && order.sellerId !== user.id) {
        await db.notification.create({
          data: {
            userId: order.sellerId,
            title: `Encomenda #${order.number} aprovada pelo suporte`,
            body: `O pagamento de ${order.product.title} foi confirmado pela equipa RIVO.`,
            kind: 'ORDER',
          },
        })
      }

      // Real integrations: webhooks, Meta Conversions API and UTMify (best-effort, never blocks).
      const seller = await db.user.findUnique({ where: { id: order.sellerId }, select: { subscription: { select: { plan: true } } } })
      const plan = seller?.subscription?.plan ?? 'STARTER'
      const hookPayload = {
        order: {
          id: order.id,
          number: order.number,
          product: order.product.title,
          buyer: { name: order.buyerName, email: order.buyerEmail, phone: order.buyerPhone },
          amounts: { productKz: order.productKz, bumpKz: order.bumpKz, discountKz: order.discountKz, totalKz: order.totalKz },
          status: 'APPROVED',
          payment: { provider: order.provider, entity: order.entity, reference: order.reference },
          utm: {
            source: order.utmSource, medium: order.utmMedium, campaign: order.utmCampaign,
            content: order.utmContent, term: order.utmTerm, src: order.srcParam, sck: order.sckParam,
          },
          approvedAt: updated.reviewedAt,
        },
      }
      const hookResults = await dispatchWebhooks('order.approved', plan, hookPayload, { sellerId: order.sellerId }).catch(() => [])
      const meta = await sendMetaPurchase(order.sellerId, {
        eventId: order.id,
        valueKz: order.totalKz,
        buyerEmail: order.buyerEmail,
        buyerPhone: order.buyerPhone,
        buyerName: order.buyerName,
        productName: order.product.title,
        orderId: order.id,
      }).catch((e) => ({ ok: false, error: String(e) }))
      const utmify = await sendUtmifyConversion(order.sellerId, {
        orderId: order.id,
        orderNumber: order.number,
        valueKz: order.totalKz,
        provider: order.provider,
        buyerName: order.buyerName,
        buyerEmail: order.buyerEmail,
        buyerPhone: order.buyerPhone,
        productName: order.product.title,
        createdAt: order.createdAt,
        utm: {
          utmSource: order.utmSource, utmMedium: order.utmMedium, utmCampaign: order.utmCampaign,
          utmContent: order.utmContent, utmTerm: order.utmTerm, srcParam: order.srcParam, sckParam: order.sckParam,
        },
      }).catch((e) => ({ ok: false, error: String(e) }))
      await audit(user.id, 'order.integrations_fired', {
        orderNumber: order.number,
        webhooks: hookResults.map((r) => ({ ok: r.ok, status: r.statusCode })),
        meta: { ok: meta.ok, skipped: (meta as { skipped?: boolean }).skipped ?? false },
        utmify: { ok: utmify.ok, skipped: (utmify as { skipped?: boolean }).skipped ?? false },
      })

      return Response.json({ ok: true, order: updated, integrations: { webhooks: hookResults, meta, utmify } })
    }
    if (body.action === 'reject') {
      const reason = (body.reason ?? '').trim().slice(0, 300) || 'Pagamento nao confirmado.'
      // 🔒 SEGURANÇA [VULN-RACE-1]: rejeição atômica — o estorno do saldo só
      // corre quando a transição APPROVED -> REJECTED vence a corrida; a
      // rejeição de encomendas não aprovadas corre num segundo passo sem
      // estorno (nunca duplo estorno).
      const fromApproved = await db.order.updateMany({
        where: { id, status: 'APPROVED' },
        data: { status: 'REJECTED', reviewedAt: new Date(), rejectReason: reason },
      })
      if (fromApproved.count === 1) {
        await applyBalanceChange({
          userId: order.sellerId,
          amountKz: -order.totalKz,
          kind: 'SALE_REVERT',
          orderNumber: order.number,
          note: 'Aprovacao revertida',
        }).catch((e) => console.error('[rivo:balance]', e))
      } else {
        const fromOther = await db.order.updateMany({
          where: { id, status: { notIn: ['REJECTED', 'APPROVED'] } },
          data: { status: 'REJECTED', reviewedAt: new Date(), rejectReason: reason },
        })
        if (fromOther.count === 0) {
          const cur = await db.order.findUnique({ where: { id } })
          return Response.json({ ok: true, order: cur, alreadyReviewed: true })
        }
      }
      const updated = await db.order.findUnique({ where: { id } })
      await audit(user.id, 'order.rejected', { orderNumber: order.number, reason })
      if (user.role === 'ADMIN' && order.sellerId !== user.id) {
        await db.notification.create({
          data: {
            userId: order.sellerId,
            title: `Encomenda #${order.number} nao confirmada`,
            body: reason,
            kind: 'ORDER',
          },
        })
      }
      return Response.json({ ok: true, order: updated })
    }
    if (body.action === 'reset') {
      // 🔒 SEGURANÇA [VULN-RACE-1]: reset atômico — estorno do saldo só quando
      // a transição APPROVED -> PROOF_SENT vence; caso contrário, transição
      // sem estorno. Nunca duplo estorno.
      const fromApproved = await db.order.updateMany({
        where: { id, status: 'APPROVED' },
        data: { status: 'PROOF_SENT', reviewedAt: null, rejectReason: null },
      })
      if (fromApproved.count === 1) {
        await applyBalanceChange({
          userId: order.sellerId,
          amountKz: -order.totalKz,
          kind: 'SALE_REVERT',
          orderNumber: order.number,
          note: 'Encomenda devolvida para revisao',
        }).catch((e) => console.error('[rivo:balance]', e))
      } else {
        const fromOther = await db.order.updateMany({
          where: { id, status: { notIn: ['PROOF_SENT', 'APPROVED'] } },
          data: { status: 'PROOF_SENT', reviewedAt: null, rejectReason: null },
        })
        if (fromOther.count === 0) {
          const cur = await db.order.findUnique({ where: { id } })
          return Response.json({ ok: true, order: cur, alreadyReviewed: true })
        }
      }
      const updated = await db.order.findUnique({ where: { id } })
      await audit(user.id, 'order.reset', { orderNumber: order.number })
      return Response.json({ ok: true, order: updated })
    }
    return jsonError('Accao invalida.')
  } catch (err) {
    return handleRouteError(err)
  }
}
