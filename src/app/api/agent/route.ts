import { db } from '@/lib/db'
import { requireUser, handleRouteError, jsonError, audit } from '@/lib/session'

// Centro do Agente RivoPay — mirrors KuboPay's "Agente" integration centre:
// stats over the whole decision history plus the safety limits the producer
// controls (auto-approval toggle + minimum confidence).
//
//   GET  -> { agent: { enabled, minConfidence }, stats: {...}, logs: [...] }
//   PUT  -> { enabled?, minConfidence? }  (minConfidence validated 70-100)
export async function GET() {
  try {
    const user = await requireUser()
    const [u, logs, byDecision, avgDuration] = await Promise.all([
      db.user.findUnique({
        where: { id: user.id },
        select: { autoApproveAI: true, agentMinConfidence: true },
      }),
      db.agentLog.findMany({
        where: { sellerId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      db.agentLog.groupBy({
        by: ['decision'],
        where: { sellerId: user.id },
        _count: { _all: true },
      }),
      db.agentLog.aggregate({
        where: { sellerId: user.id, durationMs: { not: null } },
        _avg: { durationMs: true },
      }),
    ])

    const counts: Record<string, number> = { AUTO_APPROVED: 0, REVIEW: 0, REJECTED: 0, ERROR: 0 }
    for (const row of byDecision) counts[row.decision] = row._count._all

    const avgMs = avgDuration._avg.durationMs ?? null

    return Response.json({
      agent: {
        enabled: u?.autoApproveAI ?? false,
        minConfidence: u?.agentMinConfidence ?? 85,
      },
      stats: {
        autoApproved: counts.AUTO_APPROVED,
        review: counts.REVIEW,
        rejected: counts.REJECTED,
        errors: counts.ERROR,
        avgSeconds: avgMs === null ? null : Math.round(avgMs / 100) / 10,
        total: counts.AUTO_APPROVED + counts.REVIEW + counts.REJECTED + counts.ERROR,
      },
      logs,
    })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function PUT(req: Request) {
  try {
    const user = await requireUser()
    const body = (await req.json()) as { enabled?: unknown; minConfidence?: unknown }

    const data: { autoApproveAI?: boolean; agentMinConfidence?: number } = {}
    if (typeof body.enabled === 'boolean') data.autoApproveAI = body.enabled
    if (body.minConfidence !== undefined) {
      const min = Number(body.minConfidence)
      if (!Number.isFinite(min) || min < 70 || min > 100 || Math.round(min) !== min) {
        return jsonError('A confianca minima deve ser um numero inteiro entre 70 e 100.')
      }
      data.agentMinConfidence = Math.round(min)
    }
    if (Object.keys(data).length === 0) return jsonError('Nada para actualizar.')

    const updated = await db.user.update({
      where: { id: user.id },
      data,
      select: { autoApproveAI: true, agentMinConfidence: true },
    })

    await audit(user.id, 'agent.settings', data)

    return Response.json({
      ok: true,
      agent: { enabled: updated.autoApproveAI, minConfidence: updated.agentMinConfidence },
    })
  } catch (err) {
    return handleRouteError(err)
  }
}
