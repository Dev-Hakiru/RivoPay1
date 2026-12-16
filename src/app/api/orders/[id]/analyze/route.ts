import { db } from '@/lib/db'
import { requireUser, handleRouteError, jsonError } from '@/lib/session'
import { analyzeProofImage, describeAiFailure } from '@/lib/ai'
import { maybeAutoApprove } from '@/lib/autoapprove'
import { logAgentAnalysis, logAgentError } from '@/lib/agentlog'

type Ctx = { params: Promise<{ id: string }> }

// Igual a rota do comprador: o budget de retries do ai.ts chega a ~50 s.
export const maxDuration = 60

// Manual AI re-analysis of an order's payment proof (seller or admin).
export async function POST(_req: Request, { params }: Ctx) {
  try {
    const user = await requireUser()
    const { id } = await params
    const order = await db.order.findUnique({
      where: { id },
      include: { seller: { select: { autoApproveAI: true, agentMinConfidence: true } } },
    })
    if (!order) return jsonError('Encomenda nao encontrada.', 404)
    if (order.sellerId !== user.id && user.role !== 'ADMIN') return jsonError('Sem permissao.', 403)
    if (!order.proofUrl) return jsonError('Esta encomenda ainda nao tem comprovativo.')
    if (!/^data:(image|application\/pdf)/i.test(order.proofUrl)) {
      return jsonError('A analise por IA esta disponivel apenas para comprovativos em imagem (JPG, PNG, WEBP) ou PDF.')
    }

    let startedAt = Date.now()
    try {
      startedAt = Date.now()
      const analysis = await analyzeProofImage(order.proofUrl, {
        orderNumber: order.number,
        expectedKz: order.totalKz,
        expectedEntity: order.entity,
        expectedReference: order.reference,
        provider: order.provider,
      })
      await db.order.update({
        where: { id },
        data: {
          aiVerdict: analysis.verdict,
          aiAnalysis: JSON.stringify(analysis).slice(0, 6000),
          aiAnalyzedAt: new Date(),
        },
      })
      // Honours the seller's auto-approval toggle (no-op when disabled).
      const autoApproved = await maybeAutoApprove(order.id, analysis)
      // Decision history for the agent centre (never throws).
      await logAgentAnalysis({
        sellerId: order.sellerId,
        orderId: order.id,
        orderNumber: order.number,
        analysis,
        autoApproved,
        autoApproveEnabled: order.seller?.autoApproveAI ?? false,
        minConfidence: order.seller?.agentMinConfidence ?? 85,
        totalKz: order.totalKz,
        entity: order.entity,
        reference: order.reference,
        durationMs: Date.now() - startedAt,
      })
      return Response.json({ ok: true, analysis, autoApproved })
    } catch (e) {
      const message = describeAiFailure(e)
      console.error('[rivo:ai]', 'Manual proof analysis failed:', e instanceof Error ? e.message : String(e))
      await logAgentError({ sellerId: order.sellerId, orderId: order.id, orderNumber: order.number, reason: message.slice(0, 220), durationMs: Date.now() - startedAt })
      // 503 (service unavailable) — never 502, which reads as a broken gateway to the user.
      return jsonError(message, 503)
    }
  } catch (err) {
    return handleRouteError(err)
  }
}
