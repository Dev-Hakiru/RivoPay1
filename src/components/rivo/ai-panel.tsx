'use client'

// Shared AI proof-analysis panel used by the producer workspace and the admin console.
import { useState } from 'react'
import { Check, Loader2, Sparkles } from 'lucide-react'
import { apiSend, type OrderFull, type ProofAnalysis } from '@/components/rivo/api'
import { kz } from '@/lib/rivo'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'

export function AiVerdictBadge({ verdict }: { verdict: string }) {
  const map: Record<string, string> = {
    APPROVED: 'bg-green-500/15 text-green-300 border-green-500/40',
    REJECTED: 'bg-red-950/50 text-red-300 border-red-900',
    UNCERTAIN: 'bg-yellow-500/10 text-yellow-200 border-yellow-500/40',
  }
  const label: Record<string, string> = {
    APPROVED: 'IA: aprovado',
    REJECTED: 'IA: reprovado',
    UNCERTAIN: 'IA: incerto',
  }
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-semibold whitespace-nowrap ${map[verdict] ?? 'bg-white/10 text-zinc-300 border-white/20'}`}>
      {label[verdict] ?? verdict}
    </span>
  )
}

export function AiAnalysisPanel({ order, onChanged }: { order: OrderFull; onChanged?: () => void }) {
  const { toast } = useToast()
  const [analysis, setAnalysis] = useState<ProofAnalysis | null>(() => {
    if (!order.aiAnalysis) return null
    try {
      return JSON.parse(order.aiAnalysis) as ProofAnalysis
    } catch {
      return null
    }
  })
  const [autoApproved, setAutoApproved] = useState<boolean>(() => {
    if (!order.aiAnalysis) return false
    try {
      return (JSON.parse(order.aiAnalysis) as ProofAnalysis).autoApproved === true
    } catch {
      return false
    }
  })
  const [busy, setBusy] = useState(false)

  async function run() {
    setBusy(true)
    try {
      const res = await apiSend<{ ok: boolean; analysis: ProofAnalysis; autoApproved?: boolean }>(`/api/orders/${order.id}/analyze`, 'POST')
      setAnalysis(res.analysis)
      setAutoApproved(res.autoApproved === true)
      toast({
        title: res.autoApproved ? 'Venda libertada automaticamente' : 'Analise concluida',
        description: res.autoApproved
          ? 'Todos os criterios passaram: encomenda aprovada e integracoes disparadas.'
          : `Veredicto da IA: ${res.analysis.verdict}`,
      })
      onChanged?.()
    } catch (e) {
      toast({ title: 'Analise por IA indisponivel', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const verdictColor =
    analysis?.verdict === 'APPROVED'
      ? 'border-green-500/40 bg-green-500/10'
      : analysis?.verdict === 'REJECTED'
        ? 'border-red-900 bg-red-950/40'
        : 'border-yellow-500/40 bg-yellow-500/10'

  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs uppercase tracking-widest text-zinc-500 font-manrope flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#ef233c]" /> Analise automatica (IA)
        </p>
        <Button
          variant="outline"
          size="sm"
          className="h-7 text-xs border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10"
          disabled={busy}
          onClick={() => void run()}
        >
          {busy ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <Sparkles className="w-3 h-3 mr-1" />}
          {analysis ? 'Reanalisar' : 'Analisar com IA'}
        </Button>
      </div>

      {analysis && (
        <div className={`rounded-md border p-3 space-y-2 text-xs ${verdictColor}`}>
          <div className="flex items-center gap-2 flex-wrap">
            <AiVerdictBadge verdict={analysis.verdict} />
            <span className="text-zinc-400">confianca {analysis.confidence}%</span>
            {autoApproved && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-green-500/40 bg-green-500/15 text-green-300 text-[10px] font-semibold">
                <Check className="w-3 h-3" /> venda libertada automaticamente
              </span>
            )}
            {analysis.isPaymentProof ? (
              <span className="text-zinc-400">comprovativo identificado</span>
            ) : (
              <span className="text-red-300">nao parece comprovativo de pagamento</span>
            )}
          </div>
          {analysis.summary && <p className="text-zinc-200">{analysis.summary}</p>}
          <div className="grid grid-cols-2 gap-2 text-zinc-300">
            <span>
              Valor detectado:{' '}
              <strong className="text-white">{analysis.detected.amountKz ? kz(analysis.detected.amountKz) : '-'}</strong>
              {analysis.detected.amountKz && analysis.detected.amountKz !== order.totalKz ? (
                <span className="text-yellow-300"> (esperado {kz(order.totalKz)})</span>
              ) : null}
            </span>
            <span>
              Referencia: <strong className="text-white">{analysis.detected.reference ?? '-'}</strong>
              {analysis.detected.reference && analysis.detected.reference !== order.reference ? (
                <span className="text-yellow-300"> (esperada {order.reference})</span>
              ) : null}
            </span>
            <span>Entidade: <strong className="text-white">{analysis.detected.entity ?? '-'}</strong></span>
            <span>Metodo: <strong className="text-white">{analysis.detected.provider ?? '-'}</strong></span>
          </div>
          {analysis.warnings.length > 0 && (
            <ul className="list-disc list-inside text-yellow-200/90 space-y-0.5">
              {analysis.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}
          <p className="text-[10px] text-zinc-500">
            A IA e uma ajuda de triagem: confirma sempre no extrato do banco antes de aprovar.
          </p>
        </div>
      )}
    </div>
  )
}
