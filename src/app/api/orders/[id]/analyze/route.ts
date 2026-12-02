import { db } from '@/lib/db'
import { requireUser, handleRouteError, jsonError } from '@/lib/session'
import { analyzeProofImage } from '@/lib/ai'
import { maybeAutoApprove } from '@/lib/autoapprove'

type Ctx = { params: Promise<{ id: string }> }

// Manual AI re-analysis of an order's payment proof (seller or admin).
export async function POST(_req: Request, { params }: Ctx) {
  try {
    const user = await requireUser()
    const { id } = await params
    const order = await db.order.findUnique({ where: { id } })
    if (!order) return jsonError('Encomenda nao encontrada.', 404)
    if (order.sellerId !== user.id && user.role !== 'ADMIN') return jsonError('Sem permissao.', 403)
    if (!order.proofUrl) return jsonError('Esta encomenda ainda nao tem comprovativo.')
    if (!order.proofUrl.startsWith('data:image')) {
      return jsonError('A analise por IA esta disponivel apenas para comprovativos em imagem (JPG, PNG, WEBP).')
    }

    try {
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
      return Response.json({ ok: true, analysis, autoApproved })
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      console.error('[rivo:ai]', 'Manual proof analysis failed:', message)
      // 503 (service unavailable) — never 502, which reads as a broken gateway to the user.
      return jsonError('A analise por IA falhou neste momento. Tenta novamente em segundos.', 503)
    }
  } catch (err) {
    return handleRouteError(err)
  }
}
