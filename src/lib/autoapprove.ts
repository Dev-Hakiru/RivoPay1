// Auto-release of orders after AI proof analysis.
// Called fire-and-forget right after an analysis succeeds (checkout submit or
// manual re-analysis). Never throws to the buyer flow: all errors are logged.
//
// Policy (all criteria must pass):
//   1. Seller enabled "Aprovacao automatica por IA" (User.autoApproveAI)
//   2. Order still in PROOF_SENT (not yet reviewed by a human)
//   3. Proof image is not a reused/duplicate of another active order's proof
//   4. shouldAutoApprove(): APPROVED verdict + confidence >= limiar do
//      produtor (User.agentMinConfidence, por defeito 85) + amount and
//      reference read from the image match the order
import { db } from '@/lib/db'
import { audit } from '@/lib/session'
import { dispatchWebhooks } from '@/lib/webhooks'
import { sendMetaPurchase, sendUtmifyConversion } from '@/lib/tracking'
import { applyBalanceChange } from '@/lib/balance'
import { shouldAutoApprove, type ProofAnalysis } from '@/lib/ai'

export async function maybeAutoApprove(orderId: string, analysis: ProofAnalysis): Promise<boolean> {
  try {
    const order = await db.order.findUnique({
      where: { id: orderId },
      include: {
        product: { select: { title: true } },
        seller: { select: { autoApproveAI: true, agentMinConfidence: true, subscription: { select: { plan: true } } } },
      },
    })
    if (!order) return false
    // Only flip fresh proofs that nobody reviewed yet — never touch human decisions.
    if (order.status !== 'PROOF_SENT') return false
    if (!order.seller?.autoApproveAI) return false

    const gate = shouldAutoApprove(analysis, {
      totalKz: order.totalKz,
      entity: order.entity,
      reference: order.reference,
    }, order.seller?.agentMinConfidence ?? 85)
    if (!gate.ok) {
      console.log('[rivo:ai]', `Auto-approve skipped for #${order.number}: ${gate.reason}`)
      return false
    }

    // Duplicate-proof guard: the same image (by hash) used on any other active
    // order is a strong fraud signal — never auto-approve those.
    if (order.proofHash) {
      const dup = await db.order.findFirst({
        where: { proofHash: order.proofHash, id: { not: order.id }, status: { not: 'REJECTED' } },
        select: { number: true },
      })
      if (dup) {
        console.log('[rivo:ai]', `Auto-approve skipped for #${order.number}: duplicate proof of #${dup.number}`)
        return false
      }
    }

    const storedAnalysis = JSON.stringify({ ...analysis, autoApproved: true }).slice(0, 6000)
    const updated = await db.order.update({
      where: { id: order.id },
      data: {
        status: 'APPROVED',
        reviewedAt: new Date(),
        rejectReason: null,
        aiAnalysis: storedAnalysis,
      },
    })

    await audit(order.sellerId, 'order.auto_approved', {
      orderNumber: order.number,
      confidence: analysis.confidence,
      minConfidence: order.seller?.agentMinConfidence ?? 85,
      detected: analysis.detected,
    })
    await db.notification.create({
      data: {
        userId: order.sellerId,
        title: `Encomenda #${order.number} aprovada automaticamente pela IA`,
        body: `Comprovativo validado (confianca ${analysis.confidence}%): valor e referencia conferem. ${order.product.title}.`,
        kind: 'ORDER',
      },
    })

    // Saldo: credita o total da venda no produtor.
    await applyBalanceChange({
      userId: order.sellerId,
      amountKz: order.totalKz,
      kind: 'SALE',
      orderNumber: order.number,
      note: order.product.title,
    }).catch((e) => console.error('[rivo:balance]', e))

    // Same integration chain as manual approval (best-effort, never blocks).
    const plan = order.seller.subscription?.plan ?? 'STARTER'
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
        approvedBy: 'AI',
      },
    }
    await dispatchWebhooks('order.approved', plan, hookPayload, { sellerId: order.sellerId }).catch(() => [])
    await sendMetaPurchase(order.sellerId, {
      eventId: order.id,
      valueKz: order.totalKz,
      buyerEmail: order.buyerEmail,
      buyerPhone: order.buyerPhone,
      buyerName: order.buyerName,
      productName: order.product.title,
      orderId: order.id,
    }).catch(() => ({ ok: false }))
    await sendUtmifyConversion(order.sellerId, {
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
    }).catch(() => ({ ok: false }))

    console.log('[rivo:ai]', `Order #${order.number} auto-approved by AI (confidence ${analysis.confidence}%)`)
    return true
  } catch (e) {
    console.error('[rivo:ai]', 'Auto-approve failed:', e instanceof Error ? e.message : e)
    return false
  }
}
