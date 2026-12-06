// Persist one line of the "Agente RivoPay" decision history (mirrors the
// decision table shown in the agent centre). Called by both analyze routes
// after every attempt — success or failure — so the producer can audit
// exactly what the agent did and why.
//
// Fire-and-forget safe by contract: logging must NEVER break the buyer or
// producer flows, so every error is swallowed after being logged.
import { db } from '@/lib/db'
import { shouldAutoApprove, type ProofAnalysis } from '@/lib/ai'

export type AgentDecision = 'AUTO_APPROVED' | 'REVIEW' | 'REJECTED' | 'ERROR'

type SuccessInput = {
  sellerId: string
  orderId: string
  orderNumber: number
  analysis: ProofAnalysis
  autoApproved: boolean
  autoApproveEnabled: boolean
  minConfidence: number
  totalKz: number
  entity: string
  reference: string
  durationMs: number
}

type ErrorInput = {
  sellerId: string
  orderId: string
  orderNumber: number
  reason: string
  durationMs: number
}

// Decides the classification for a completed analysis and stores it.
//   AUTO_APPROVED — gate passed and the order was released automatically
//   REJECTED      — the IA verdict itself rejected the proof
//   REVIEW        — everything else: verdict UNCERTAIN, confidence below the
//                   producer's threshold, mismatched data, or auto-approve
//                   disabled/failed; the producer decides manually
export async function logAgentAnalysis(input: SuccessInput): Promise<void> {
  try {
    const gate = shouldAutoApprove(input.analysis, {
      totalKz: input.totalKz,
      entity: input.entity,
      reference: input.reference,
    }, input.minConfidence)

    let decision: AgentDecision
    let reasons: string[]
    if (input.autoApproved) {
      decision = 'AUTO_APPROVED'
      reasons = [gate.reason]
    } else if (input.analysis.verdict === 'REJECTED') {
      decision = 'REJECTED'
      reasons = input.analysis.warnings.length > 0
        ? input.analysis.warnings
        : [input.analysis.summary || 'veredicto da IA: reprovado']
    } else if (gate.ok) {
      // Gate passed but the release didn't happen (toggle off, duplicate-proof
      // guard, or order already reviewed). Surface the most likely cause.
      decision = 'REVIEW'
      reasons = input.autoApproveEnabled
        ? ['criterios passaram mas a liberacao foi bloqueada (comprovativo duplicado ou encomenda ja revista)']
        : ['aprovacao automatica desactivada — decisao manual do produtor']
    } else {
      decision = 'REVIEW'
      reasons = [gate.reason, ...input.analysis.warnings.slice(0, 2)]
    }

    await db.agentLog.create({
      data: {
        sellerId: input.sellerId,
        orderId: input.orderId,
        orderNumber: input.orderNumber,
        decision,
        verdict: input.analysis.verdict,
        confidence: input.analysis.confidence,
        reasons: JSON.stringify(reasons).slice(0, 2000),
        extracted: JSON.stringify(input.analysis.detected).slice(0, 1200),
        durationMs: Math.max(0, Math.min(120_000, Math.round(input.durationMs))),
      },
    })
  } catch (e) {
    console.error('[rivo:agent]', 'Failed to persist agent decision:', e instanceof Error ? e.message : e)
  }
}

export async function logAgentError(input: ErrorInput): Promise<void> {
  try {
    await db.agentLog.create({
      data: {
        sellerId: input.sellerId,
        orderId: input.orderId,
        orderNumber: input.orderNumber,
        decision: 'ERROR',
        reasons: JSON.stringify([input.reason]).slice(0, 2000),
        durationMs: Math.max(0, Math.min(120_000, Math.round(input.durationMs))),
      },
    })
  } catch (e) {
    console.error('[rivo:agent]', 'Failed to persist agent error:', e instanceof Error ? e.message : e)
  }
}
