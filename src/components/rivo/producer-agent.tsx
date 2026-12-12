'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Bot, Eye, Loader2, ShieldCheck, Timer, X } from 'lucide-react'
import { apiGet, apiSend } from '@/components/rivo/api'
import { fmtDateTime, kz } from '@/lib/rivo'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { StatCard } from './producer-shared'

/* ================= Agente RivoPay ================= */

type AgentDecisionValue = 'AUTO_APPROVED' | 'REVIEW' | 'REJECTED' | 'ERROR'

type AgentLogEntry = {
  id: string
  orderId: string | null
  orderNumber: number | null
  decision: AgentDecisionValue
  verdict: string | null
  confidence: number | null
  reasons: string
  extracted: string | null
  durationMs: number | null
  createdAt: string
}

type AgentData = {
  agent: { enabled: boolean; minConfidence: number }
  stats: { autoApproved: number; review: number; rejected: number; errors: number; avgSeconds: number | null; total: number }
  logs: AgentLogEntry[]
}

const DECISION_META: Record<AgentDecisionValue, { label: string; cls: string }> = {
  AUTO_APPROVED: { label: 'Aprovado pelo agente', cls: 'bg-green-500/15 text-green-300 border-green-500/40' },
  REVIEW: { label: 'Pendente de revisao', cls: 'bg-yellow-500/10 text-yellow-200 border-yellow-500/40' },
  REJECTED: { label: 'Rejeitado', cls: 'bg-red-950/50 text-red-300 border-red-900' },
  ERROR: { label: 'Falhou', cls: 'bg-white/10 text-zinc-300 border-white/20' },
}

function AgentDecisionBadge({ decision }: { decision: AgentDecisionValue }) {
  const meta = DECISION_META[decision] ?? DECISION_META.ERROR
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-semibold whitespace-nowrap ${meta.cls}`}>
      {meta.label}
    </span>
  )
}

// Compact pointer inside Definicoes — the full control lives in the Agente section.
function AgentTeaserCard({ onOpen }: { onOpen: () => void }) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.02] p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
      <div className="space-y-1.5 min-w-0">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-[#ef233c]" />
          <h3 className="font-semibold text-white">Agente RivoPay</h3>
        </div>
        <p className="text-xs text-zinc-400 leading-relaxed">
          O agente analisa cada comprovativo enviado pelo comprador, confere valor, entidade e referencia com a encomenda e
          pode libertar a venda sozinho. No centro do Agente activas a analise automatica, ajustas a confianca minima e vês
          todo o historico de decisoes.
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        className="h-8 shrink-0 border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10"
        onClick={onOpen}
      >
        Abrir centro do Agente
      </Button>
    </div>
  )
}

function AgentSection() {
  const { toast } = useToast()
  const [data, setData] = useState<AgentData | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [minConf, setMinConf] = useState(85)
  const [saving, setSaving] = useState(false)
  const [filter, setFilter] = useState<'all' | AgentDecisionValue>('all')
  const [selected, setSelected] = useState<AgentLogEntry | null>(null)

  const load = useCallback(() => {
    apiGet<AgentData>('/api/agent')
      .then((d) => {
        setData(d)
        setEnabled(d.agent.enabled)
        setMinConf(d.agent.minConfidence)
      })
      .catch(() => {
        toast({ title: 'Nao foi possivel carregar o Agente', description: 'Tenta recarregar a pagina.', variant: 'destructive' })
      })
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  async function save() {
    setSaving(true)
    try {
      const res = await apiSend<{ agent: { enabled: boolean; minConfidence: number } }>('/api/agent', 'PUT', {
        enabled,
        minConfidence: minConf,
      })
      setEnabled(res.agent.enabled)
      setMinConf(res.agent.minConfidence)
      toast({
        title: 'Limites do agente guardados',
        description: res.agent.enabled
          ? `Analise automatica activa com confianca minima de ${res.agent.minConfidence}%.`
          : 'Analise automatica desactivada: tudo vai para revisao manual.',
      })
    } catch (e) {
      toast({ title: 'Nao foi possivel guardar', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const logs = useMemo(() => {
    const all = data?.logs ?? []
    return filter === 'all' ? all : all.filter((l) => l.decision === filter)
  }, [data, filter])

  function parseReasons(l: AgentLogEntry): string[] {
    try {
      const arr = JSON.parse(l.reasons) as unknown
      return Array.isArray(arr) ? arr.map(String) : [String(arr)]
    } catch {
      return [l.reasons]
    }
  }

  function parseExtracted(l: AgentLogEntry): Record<string, string | number | null> | null {
    if (!l.extracted) return null
    try {
      const obj = JSON.parse(l.extracted) as unknown
      return obj && typeof obj === 'object' ? (obj as Record<string, string | number | null>) : null
    } catch {
      return null
    }
  }

  const stats = data?.stats
  const selectedExtracted = selected ? parseExtracted(selected) : null

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="min-w-0">
          <h2 className="text-xl font-bold font-manrope text-white flex items-center gap-2">
            <Bot className="w-5 h-5 text-[#ef233c]" /> Agente RivoPay
          </h2>
          <p className="text-sm text-zinc-400 mt-1">Analise de comprovativos e revisao de pagamentos — o agente confere valor, entidade e referencia por ti.</p>
        </div>
        <span
          className={`inline-flex px-2.5 py-1 rounded-full border text-xs font-semibold whitespace-nowrap ${
            enabled ? 'bg-green-500/15 text-green-300 border-green-500/40' : 'bg-white/10 text-zinc-300 border-white/20'
          }`}
        >
          {enabled ? 'Analise automatica activa' : 'Analise automatica desactivada'}
        </span>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Aprovadas pelo agente" value={String(stats?.autoApproved ?? 0)} hint="libertadas sem toque humano" icon={ShieldCheck} />
        <StatCard label="Em revisao" value={String(stats?.review ?? 0)} hint="esperam decisao manual" icon={Eye} />
        <StatCard label="Rejeitadas" value={String(stats?.rejected ?? 0)} hint="comprovativo nao confere" icon={X} />
        <StatCard label="Tempo medio" value={stats?.avgSeconds != null ? `${stats.avgSeconds} s` : '—'} hint="duracao de cada analise" icon={Timer} />
      </div>

      {/* Limites de seguranca */}
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5 space-y-5">
        <div>
          <h3 className="font-semibold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#ef233c]" /> Limites de seguranca
          </h3>
          <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
            A leitura da imagem nao confirma a liquidacao bancaria. Sem confirmacao configurada, qualquer divergencia ou duvida
            segue para revisao humana — nada e aprovado sem criterio.
          </p>
        </div>
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-0.5 min-w-0">
            <p className="text-sm text-white">Activar analise automatica</p>
            <p className="text-xs text-zinc-500">O agente liberta a encomenda sozinho quando todos os criterios passam.</p>
          </div>
          <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Activar analise automatica" />
        </div>
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center justify-between">
            <Label htmlFor="agent-confidence" className="text-sm text-white">
              Confianca minima
            </Label>
            <span className="text-sm font-semibold text-white">{minConf}%</span>
          </div>
          <Slider
            id="agent-confidence"
            min={70}
            max={100}
            step={1}
            value={[minConf]}
            onValueChange={(v) => setMinConf(Array.isArray(v) ? (v[0] ?? minConf) : Number(v))}
            aria-label="Confianca minima do agente"
          />
          <p className="text-[11px] text-zinc-500">
            Abaixo deste nivel de confianca a encomenda vai para revisao manual, mesmo que o valor e a referencia confiram.
          </p>
        </div>
        <Button disabled={saving || data === null} onClick={() => void save()}>
          {saving && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
          Guardar limites
        </Button>
      </div>

      {/* Historico de decisoes */}
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h3 className="font-semibold text-white">Historico de decisoes</h3>
          <Select value={filter} onValueChange={(v) => setFilter(v as 'all' | AgentDecisionValue)}>
            <SelectTrigger className="w-56 h-9 text-xs border-white/15 bg-white/5 text-zinc-200">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-zinc-900 border-white/15">
              <SelectItem value="all">Todas as decisoes</SelectItem>
              <SelectItem value="AUTO_APPROVED">Aprovadas pelo agente</SelectItem>
              <SelectItem value="REVIEW">Pendentes de revisao</SelectItem>
              <SelectItem value="REJECTED">Rejeitadas</SelectItem>
              <SelectItem value="ERROR">Falhas de analise</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {data === null ? (
          <p className="text-sm text-zinc-500 py-6 text-center">A carregar historico...</p>
        ) : logs.length === 0 ? (
          <p className="text-sm text-zinc-500 py-6 text-center">
            {filter === 'all'
              ? 'Sem decisoes registadas ainda. O agente regista cada analise quando um comprador envia um comprovativo.'
              : 'Nenhuma decisao neste filtro.'}
          </p>
        ) : (
          <div className="max-h-96 overflow-y-auto divide-y divide-white/5 rounded-md border border-white/5 thin-scroll">
            {logs.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setSelected(l)}
                className="w-full text-left px-3 py-2.5 hover:bg-white/5 transition-colors flex flex-col gap-1 min-w-0"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-white">{l.orderNumber ? `Encomenda #${l.orderNumber}` : 'Analise'}</span>
                  <AgentDecisionBadge decision={l.decision} />
                  <span className="ml-auto text-[11px] text-zinc-500">{fmtDateTime(l.createdAt)}</span>
                </div>
                <p className="text-xs text-zinc-400 truncate">{parseReasons(l)[0] ?? ''}</p>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Detalhe da decisao */}
      <Dialog open={selected !== null} onOpenChange={(open) => { if (!open) setSelected(null) }}>
        <DialogContent className="bg-zinc-950 border-white/15 max-w-lg max-h-[85vh] overflow-y-auto">
          {selected && (
            <div className="space-y-4">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-white">
                  <Bot className="w-4 h-4 text-[#ef233c]" /> Analise do Agente{selected.orderNumber ? ` — Encomenda #${selected.orderNumber}` : ''}
                </DialogTitle>
              </DialogHeader>
              <div className="flex items-center gap-2 flex-wrap">
                <AgentDecisionBadge decision={selected.decision} />
                {selected.verdict && <span className="text-xs text-zinc-400">veredicto IA: {selected.verdict}</span>}
                {selected.confidence !== null && <span className="text-xs text-zinc-400">confianca {selected.confidence}%</span>}
                {selected.durationMs !== null && <span className="text-xs text-zinc-500">{(selected.durationMs / 1000).toFixed(1)} s</span>}
                <span className="ml-auto text-[11px] text-zinc-500">{fmtDateTime(selected.createdAt)}</span>
              </div>
              {selectedExtracted && (
                <div className="grid grid-cols-2 gap-2 text-xs rounded-md border border-white/10 p-3 text-zinc-400">
                  <span>
                    Valor lido: <strong className="text-white">{selectedExtracted.amountKz ? kz(Number(selectedExtracted.amountKz)) : '-'}</strong>
                  </span>
                  <span>
                    Referencia: <strong className="text-white">{selectedExtracted.reference ?? '-'}</strong>
                  </span>
                  <span>
                    Entidade: <strong className="text-white">{selectedExtracted.entity ?? '-'}</strong>
                  </span>
                  <span>
                    Metodo: <strong className="text-white">{selectedExtracted.provider ?? '-'}</strong>
                  </span>
                  <span className="col-span-2">
                    Data no comprovativo: <strong className="text-white">{selectedExtracted.date ?? '-'}</strong>
                  </span>
                </div>
              )}
              <div>
                <p className="text-xs uppercase tracking-widest text-zinc-500 mb-1.5">Justificacao</p>
                <ul className="list-disc list-inside text-xs text-zinc-300 space-y-1">
                  {parseReasons(selected).map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
              <p className="text-[10px] text-zinc-500">A IA e uma ajuda de triagem: confirma sempre no extrato do banco antes de aprovar.</p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

export { AgentDecisionBadge, AgentSection, AgentTeaserCard }
export type { AgentData, AgentDecisionValue, AgentLogEntry }
