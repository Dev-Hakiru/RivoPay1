import { db } from '@/lib/db'
import { jsonError, handleRouteError } from '@/lib/session'
import { analyzeProofImage, describeAiFailure } from '@/lib/ai'
import { maybeAutoApprove } from '@/lib/autoapprove'
import { logAgentAnalysis, logAgentError } from '@/lib/agentlog'

// A analise IA pode levar ate ~50 s (budget do ai.ts com retries); 60 s e o
// maximo do plano Hobby e da margem para modelos lentos ou free tier congestionado.
export const maxDuration = 60

type Ctx = { params: Promise<{ id: string }> }

// Public (buyer-side) AI analysis trigger.
//
// Why it exists: on serverless hosts (Netlify/Vercel) the fire-and-forget
// background promise started inside the checkout PATCH response is not
// guaranteed to run — the function can be frozen as soon as the response is
// sent. This endpoint lets the buyer's status page start the analysis inside
// its OWN request window, which is always executed.
//
// Safety rails:
//   - order id is an unguessable cuid (same trust model as GET /api/checkout/[id]);
//   - only runs while the order is PROOF_SENT and the proof is an image or PDF;
//   - server-side rate limit: one run per AI_ANALYZE_COOLDOWN_MS per order;
//   - returns only verdict-level info (no proof data, no seller data).
const AI_ANALYZE_COOLDOWN_MS = 60_000

export async function POST(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params
    const order = await db.order.findUnique({
      where: { id },
      include: { seller: { select: { autoApproveAI: true, agentMinConfidence: true } } },
    })
    if (!order) return jsonError('Encomenda nao encontrada.', 404)
    if (order.status !== 'PROOF_SENT') {
      return Response.json({ ok: true, skipped: 'estado_actual', verdict: order.aiVerdict ?? null })
    }
    if (!order.proofUrl || !/^data:(image|application\/pdf)/i.test(order.proofUrl)) {
      return Response.json({ ok: true, skipped: 'sem_imagem' })
    }
    const last = order.aiAnalyzedAt?.getTime() ?? 0
    if (Date.now() - last < AI_ANALYZE_COOLDOWN_MS) {
      return Response.json({ ok: true, skipped: 'cooldown', verdict: order.aiVerdict ?? null })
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
      const autoApproved = await maybeAutoApprove(id, analysis)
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
      return Response.json({ ok: true, verdict: analysis.verdict, autoApproved })
    } catch (e) {
      console.error('[rivo:ai]', 'Buyer-triggered proof analysis failed:', e instanceof Error ? e.message : e)
      // Mensagem accionavel em portugues para o historico do Agente; o
      // detalhe tecnico (status do provider, etc.) vem do describeAiFailure.
      const reason = describeAiFailure(e).slice(0, 220)
      await logAgentError({ sellerId: order.sellerId, orderId: order.id, orderNumber: order.number, reason, durationMs: Date.now() - startedAt })
      // O comprador so ve uma mensagem generica: nada de detalhes internos.
      return Response.json({ error: 'A analise por IA falhou neste momento. O comprovativo fica registado e a analise sera repetida automaticamente; o produtor tambem pode validar manualmente.' }, { status: 503 })
    }
  } catch (err) {
    return handleRouteError(err)
  }
}
