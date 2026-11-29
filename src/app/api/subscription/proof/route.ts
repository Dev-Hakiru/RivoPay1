import { db } from '@/lib/db'
import { requireUser, handleRouteError, jsonError, notifyAdmins } from '@/lib/session'

// Producer uploads proof for a subscription payment.
export async function POST(req: Request) {
  try {
    const user = await requireUser()
    const body = (await req.json()) as { paymentId?: string; proofName?: string; proofUrl?: string }
    const paymentId = body.paymentId ?? ''
    const proofName = (body.proofName ?? '').trim().slice(0, 200) || 'comprovativo-assinatura'
    const proofUrl = body.proofUrl ?? ''

    if (!proofUrl.startsWith('data:')) return jsonError('Comprovativo invalido.')
    if (proofUrl.length > 14_000_000) return jsonError('O comprovativo nao pode exceder 10 MB.')

    const payment = await db.subscriptionPayment.findUnique({ where: { id: paymentId } })
    if (!payment || payment.userId !== user.id) return jsonError('Pagamento nao encontrado.', 404)
    if (payment.status !== 'PENDING') return jsonError('Este pagamento ja foi revisto.')

    await db.subscriptionPayment.update({
      where: { id: paymentId },
      data: { proofName, proofUrl },
    })

    await notifyAdmins(
      'Comprovativo de assinatura enviado',
      `${user.name} (${user.email}) enviou comprovativo para o plano ${payment.plan}. Verifica e activa.`,
    )

    return Response.json({ ok: true })
  } catch (err) {
    return handleRouteError(err)
  }
}
