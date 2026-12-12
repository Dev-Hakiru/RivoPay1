// Central balance ledger for producers (Kwanzas).
// Every movement of User.balanceKz goes through applyBalanceChange so the
// BalanceEvent history + the producer notification are always consistent.
// Never throws to the caller when decorated with .catch() at call sites that
// must not block the main flow (order approvals, AI auto-approval).
import { db } from '@/lib/db'
import { kz } from '@/lib/rivo'

export type BalanceKind = 'SALE' | 'SALE_REVERT' | 'ADMIN_ADJUST'

export async function applyBalanceChange(params: {
  userId: string
  amountKz: number // signed: positive = credit, negative = debit
  kind: BalanceKind
  note?: string | null
  orderNumber?: number | null
  byAdminName?: string | null
}) {
  const amount = Math.trunc(params.amountKz)
  if (amount === 0) return null

  // 🔒 SEGURANÇA [VULN-RACE-2]: incremento do saldo + registo no ledger dentro
  // da MESMA transação — se o processo morrer a meio, ou o saldo move com o
  // seu evento, ou nada acontece (CWE-367 / atomicidade, Lei 8).
  const event = await db.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id: params.userId },
      data: { balanceKz: { increment: amount } },
    })
    return tx.balanceEvent.create({
      data: {
        userId: params.userId,
        amountKz: amount,
        balanceAfterKz: updated.balanceKz,
        kind: params.kind,
        note: params.note?.slice(0, 300) || null,
        orderNumber: params.orderNumber ?? null,
        byAdminName: params.byAdminName?.slice(0, 120) || null,
      },
    })
  })

  await db.notification.create({
    data: {
      userId: params.userId,
      title:
        params.kind === 'SALE'
          ? `Venda creditada no saldo (${kz(amount)})`
          : params.kind === 'SALE_REVERT'
            ? `Saldo ajustado (${kz(amount)})`
            : amount > 0
              ? `Saldo adicionado pela equipa RIVO (${kz(amount)})`
              : `Saldo removido pela equipa RIVO (${kz(amount)})`,
      body:
        params.kind === 'SALE'
          ? `Encomenda #${params.orderNumber ?? ''} aprovada: ${kz(amount)} creditados no teu saldo.${params.note ? ` Produto: ${params.note}.` : ''}`
          : params.kind === 'SALE_REVERT'
            ? `A encomenda #${params.orderNumber ?? ''} deixou de estar aprovada: ${kz(amount)} foram retirados do teu saldo.`
            : `${amount > 0 ? 'Foram adicionados' : 'Foram removidos'} ${kz(Math.abs(amount))} ao teu saldo${params.byAdminName ? ` pela equipa RIVO (${params.byAdminName})` : ''}.${params.note ? ` Motivo: ${params.note}.` : ''}`,
      kind: 'INFO',
    },
  })

  return event
}
