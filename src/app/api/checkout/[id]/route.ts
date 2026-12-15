import { db } from '@/lib/db'
import { after } from 'next/server'
import { jsonError, handleRouteError } from '@/lib/session'
import { analyzeProofImage, computeProofHash } from '@/lib/ai'
import { maybeAutoApprove } from '@/lib/autoapprove'
import { logAgentAnalysis, logAgentError } from '@/lib/agentlog'

const AI_ANALYSIS_PARSE_ERROR = null as unknown

function parseAiAnalysis(raw: string | null): unknown {
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return AI_ANALYSIS_PARSE_ERROR
  }
}

// A analise IA corre em after() depois da resposta e pode levar ate ~25 s;
// 60 s e o maximo do plano Hobby.
export const maxDuration = 60

type Ctx = { params: Promise<{ id: string }> }

// Public order status (buyer returns to this page via ?o=<id>).
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params
    const order = await db.order.findUnique({
      where: { id },
      include: {
        product: {
          select: { title: true, coverUrl: true, fileUrl: true, fileName: true, deliveryLink: true, sellerId: true },
        },
        // Nota: o nome do vendedor NAO e incluido aqui — o estado da encomenda e
        // uma pagina publica (protegida apenas pelo id nao-avinhavel) e o
        // comprador nao deve ver dados pessoais do produtor.
      },
    })
    if (!order) return jsonError('Encomenda nao encontrada.', 404)

    return Response.json({
      order: {
        id: order.id,
        number: order.number,
        status: order.status,
        provider: order.provider,
        entity: order.entity,
        reference: order.reference,
        productKz: order.productKz,
        bumpKz: order.bumpKz,
        discountKz: order.discountKz,
        totalKz: order.totalKz,
        proofName: order.proofName,
        paymentDate: order.paymentDate,
        rejectReason: order.rejectReason,
        createdAt: order.createdAt,
        reviewedAt: order.reviewedAt,
        buyerName: order.buyerName,
        buyerEmail: order.buyerEmail,
        // Diagnostico da analise IA (sem dados sensiveis: e a leitura que a IA
        // fez do proprio comprovativo; acesso protegido pelo mesmo id nao-
        // adivinhavel que protege o estado da encomenda). aiAnalysis e JSON
        // string guardado; devolve-se em JSON quando parseavel.
        aiVerdict: order.aiVerdict ?? null,
        aiAnalyzedAt: order.aiAnalyzedAt ?? null,
        aiAnalysis: parseAiAnalysis(order.aiAnalysis),
      },
      product: {
        title: order.product.title,
        coverUrl: order.product.coverUrl,
      },
    })
  } catch (err) {
    return handleRouteError(err)
  }
}

// Buyer uploads the payment proof (comprovativo): screenshot or PDF, up to 10 MB.
export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const { id } = await params
    const body = (await req.json()) as { proofName?: string; proofUrl?: string; paymentDate?: string }
    const proofName = (body.proofName ?? '').trim().slice(0, 200) || 'comprovativo'
    const proofUrl = body.proofUrl ?? ''
    // Data do pagamento declarada pelo comprador no checkout (formato YYYY-MM-DD).
    const paymentDate = /^\d{4}-\d{2}-\d{2}$/.test((body.paymentDate ?? '').trim()) ? body.paymentDate!.trim() : null

    if (!proofUrl.startsWith('data:')) return jsonError('Comprovativo invalido.')
    // ~10 MB binary -> ~13.6M base64 chars.
    if (proofUrl.length > 14_000_000) {
      return jsonError('O comprovativo nao pode exceder 10 MB.')
    }

    const order = await db.order.findUnique({
      where: { id },
      include: { seller: { select: { autoApproveAI: true, agentMinConfidence: true } } },
    })
    if (!order) return jsonError('Encomenda nao encontrada.', 404)
    if (order.status === 'APPROVED') return jsonError('Esta encomenda ja foi aprovada.')
    if (order.status === 'REJECTED') {
      return jsonError('Esta encomenda nao foi confirmada. Contacta o vendedor.')
    }

    const updated = await db.order.update({
      where: { id },
      data: { status: 'PROOF_SENT', proofName, proofUrl, proofHash: computeProofHash(proofUrl), paymentDate },
    })

    await db.notification.create({
      data: {
        userId: order.sellerId,
        title: `Comprovativo recebido #${order.number}`,
        body: 'O comprador enviou o comprovativo. Confere no extrato e confirma o pagamento.',
        kind: 'ORDER',
      },
    })

    // AI proof analysis: automatic for image AND PDF proofs, never blocks the buyer
    // response. Runs via after() so the platform keeps the invocation alive
    // after the response is sent (a bare fire-and-forget promise is frozen
    // on serverless). After storing the verdict, the order may be
    // auto-released if the seller enabled it and every safety criterion
    // passes. The buyer status page also triggers POST /analyze as a
    // redundant path with its own cooldown.
    if (/^data:(image|application\/pdf)/i.test(proofUrl)) {
      const startedAt = Date.now()
      after(async () => {
        try {
          const analysis = await analyzeProofImage(proofUrl, {
            orderNumber: order.number,
            expectedKz: order.totalKz,
            expectedEntity: order.entity,
            expectedReference: order.reference,
            provider: order.provider,
          })
          await db.order.update({
            where: { id: order.id },
            data: {
              aiVerdict: analysis.verdict,
              aiAnalysis: JSON.stringify(analysis).slice(0, 6000),
              aiAnalyzedAt: new Date(),
            },
          })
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
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e)
          console.error('[rivo:ai]', 'Auto proof analysis failed:', message)
          await logAgentError({ sellerId: order.sellerId, orderId: order.id, orderNumber: order.number, reason: message.slice(0, 220), durationMs: Date.now() - startedAt })
        }
      })
    }

    return Response.json({
      ok: true,
      order: { id: updated.id, number: updated.number, status: updated.status },
    })
  } catch (err) {
    return handleRouteError(err)
  }
}
