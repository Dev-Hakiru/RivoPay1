'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Check,
  Download,
  Eye,
  ExternalLink,
  FileText,
  Gem,
  Layers,
  Link2,
  Loader2,
  Package,
  Pencil,
  Plug,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Timer,
  TrendingUp,
  UploadCloud,
  Users,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react'
import {
  AppFooter,
  Logo,
  NotificationsPanel,
  ProfilePanel,
  SubscriptionBadge,
  TopBarUserMenu,
} from '@/components/rivo/chrome'
import {
  apiGet,
  apiSend,
  downloadCsv,
  fileToDataUrl,
  imageToNormalizedDataUrl,
  uploadFileChunked,
  type Bump,
  type Customer,
  type Integration,
  type Metrics,
  type OrderFull,
  type OrderRow,
  type Product,
  type ProofAnalysis,
  type SessionUser,
  type Subscription,
  type SubscriptionPayment,
} from '@/components/rivo/api'
import { CATEGORY_OPTIONS, PLANS, PRODUCT_TYPE_OPTIONS, fmtDate, fmtDateTime, kz, planLabel, providerLabel, statusLabel } from '@/lib/rivo'
import { AiAnalysisPanel, AiVerdictBadge } from '@/components/rivo/ai-panel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'

type Section = 'dashboard' | 'products' | 'sales' | 'proofs' | 'customers' | 'bumps' | 'tracking' | 'agent' | 'integrations' | 'subscription' | 'notifications' | 'settings'

// Sino de venda: dois tons curtos (A5 -> D6) via WebAudio. Best-effort —
// browsers sem audio ou com autoplay bloqueado simplesmente nao tocam.
function playSaleChime() {
  try {
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }
    const Ctx = w.AudioContext ?? w.webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const notes = [880, 1174.66]
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      const t0 = ctx.currentTime + i * 0.12
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.exponentialRampToValueAtTime(0.16, t0 + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t0)
      osc.stop(t0 + 0.4)
    })
    setTimeout(() => void ctx.close().catch(() => {}), 1200)
  } catch {
    // som e best-effort; o checkout nunca depende dele
  }
}

// Preferencia de som como external store (localStorage): evita setState em
// effects e divergencia de hidratacao — o server snapshot e sempre "som ligado".
const muteStore = {
  listeners: new Set<() => void>(),
  subscribe(listener: () => void) {
    muteStore.listeners.add(listener)
    return () => muteStore.listeners.delete(listener)
  },
  get(): boolean {
    try {
      return localStorage.getItem('rivo-sale-muted') === '1'
    } catch {
      return false
    }
  },
  set(value: boolean) {
    try {
      localStorage.setItem('rivo-sale-muted', value ? '1' : '0')
    } catch {
      // persistencia e best-effort
    }
    muteStore.listeners.forEach((l) => l())
  },
}
function subscribeMute(onChange: () => void): () => void {
  return muteStore.subscribe(onChange)
}
function getMuteSnapshot(): boolean {
  return muteStore.get()
}
function getMuteServerSnapshot(): boolean {
  return false
}

// Producers often paste "drive.google.com/..." without the scheme — normalise
// before sending so the API never rejects a valid-looking link.
function normalizeDeliveryLink(raw: string | null | undefined): string | null {
  const v = (raw ?? '').trim()
  if (!v) return null
  const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v.replace(/^\/+/, '')}`
  // Must look like a real URL: scheme + host with a dot, no spaces.
  return /^https?:\/\/[^\s]+\.[^\s]+/i.test(withScheme) ? withScheme : null
}

const NAV: Array<{ id: Section; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { id: 'products', label: 'Produtos', icon: Package },
  { id: 'sales', label: 'Vendas', icon: ShoppingCart },
  { id: 'proofs', label: 'Comprovativos', icon: FileText },
  { id: 'customers', label: 'Clientes', icon: Users },
  { id: 'bumps', label: 'Order Bumps', icon: Layers },
  { id: 'tracking', label: 'Tracking', icon: Radar },
  { id: 'agent', label: 'Agente', icon: Bot },
  { id: 'integrations', label: 'Integracoes', icon: Plug },
  { id: 'subscription', label: 'Assinatura', icon: Gem },
  { id: 'notifications', label: 'Notificacoes', icon: Bell },
  { id: 'settings', label: 'Definicoes', icon: Settings },
]

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    APPROVED: 'bg-[#ef233c]/15 text-red-200 border-[#ef233c]/40',
    PROOF_SENT: 'bg-yellow-500/10 text-yellow-200 border-yellow-500/40',
    PENDING: 'bg-white/10 text-zinc-300 border-white/20',
    REJECTED: 'bg-red-950/50 text-red-300 border-red-900',
  }
  return (
    <span className={`inline-flex px-2.5 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap ${map[status] ?? 'bg-white/10 text-zinc-300 border-white/20'}`}>
      {statusLabel(status)}
    </span>
  )
}

function StatCard({ label, value, hint, icon: Icon }: { label: string; value: string; hint?: string; icon: React.ComponentType<{ className?: string }> }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs uppercase tracking-widest text-zinc-500 font-manrope">{label}</span>
        <Icon className="w-4 h-4 text-[#ef233c]" />
      </div>
      <p className="text-2xl font-bold font-manrope text-white">{value}</p>
      {hint && <p className="text-xs text-zinc-500 mt-1">{hint}</p>}
    </div>
  )
}

export function ProducerApp({ user, onLogout, initialSection }: { user: SessionUser; onLogout: () => void; initialSection?: Section }) {
  const { toast } = useToast()
  const [section, setSection] = useState<Section>(initialSection ?? 'dashboard')
  const [unread, setUnread] = useState(0)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const saleMuted = useSyncExternalStore(subscribeMute, getMuteSnapshot, getMuteServerSnapshot)
  const lastSeenRef = useRef<string | null>(null)

  useEffect(() => {
    apiGet<{ unread: number }>('/api/auth/me')
      .then((d) => setUnread(d.unread))
      .catch(() => {})
  }, [section])

  // Notificacao de compra em tempo real: sonda as notificacoes a cada 25 s;
  // quando chega uma nova encomenda/comprovativo, toca o sino e mostra toast.
  useEffect(() => {
    let alive = true
    async function tick() {
      try {
        const d = await apiGet<{ notifications: Array<{ id: string; kind: string; title: string; body: string }>; unread: number }>('/api/notifications')
        if (!alive) return
        setUnread(d.unread)
        const latest = d.notifications[0] ?? null
        if (latest) {
          // O primeiro tick apenas estabelece a baseline: nunca toca ao abrir o painel.
          const isNew = lastSeenRef.current !== null && latest.id !== lastSeenRef.current
          if (isNew && latest.kind === 'ORDER') {
            if (!saleMuted) playSaleChime()
            toast({ title: latest.title, description: latest.body })
          }
          lastSeenRef.current = latest.id
        }
      } catch {
        // sondagem silenciosa: falhas de rede nao devem incomodar o produtor
      }
    }
    void tick()
    const t = setInterval(() => void tick(), 25_000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [saleMuted, toast])

  function toggleSaleMute() {
    const next = !saleMuted
    muteStore.set(next)
    if (!next) playSaleChime()
  }

  return (
    <div className="min-h-screen flex flex-col relative z-10">
      {/* Top bar */}
      <header className="sticky top-0 z-40 bg-black/70 backdrop-blur-xl border-b border-white/5">
        <div className="flex items-center justify-between px-4 sm:px-6 py-3">
          <div className="flex items-center gap-3">
            <button className="lg:hidden p-2 text-zinc-400 hover:text-white" onClick={() => setSidebarOpen(!sidebarOpen)} aria-label="Menu">
              <Activity className="w-5 h-5" />
            </button>
            <Logo size="sm" />
            <span className="hidden sm:inline text-[10px] uppercase tracking-widest text-zinc-600 ml-2">O meu espaco de vendedor</span>
          </div>
          <div className="flex items-center gap-3">
            <button
              className="p-2 text-zinc-400 hover:text-white transition-colors"
              onClick={toggleSaleMute}
              aria-label={saleMuted ? 'Activar som de venda' : 'Silenciar som de venda'}
              title={saleMuted ? 'Som de venda silenciado' : 'Som de venda activo — toca quando entra uma compra'}
            >
              {saleMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5 text-[#ef233c]" />}
            </button>
            <button className="relative p-2 text-zinc-400 hover:text-white" onClick={() => setSection('notifications')} aria-label="Notificacoes">
              <Bell className="w-5 h-5" />
              {unread > 0 && (
                <span className="absolute -top-0.5 -right-0.5 bg-[#ef233c] text-white text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </button>
            <TopBarUserMenu user={user} onLogout={onLogout} />
          </div>
        </div>
      </header>

      <div className="flex flex-1">
        {/* Sidebar */}
        <aside
          className={`${
            sidebarOpen ? 'block' : 'hidden'
          } lg:block fixed lg:sticky top-[57px] left-0 w-64 h-[calc(100vh-57px)] lg:h-auto lg:max-h-[calc(100vh-57px)] lg:overflow-y-auto thin-scroll z-30 bg-[#050505] border-r border-white/5 p-4 self-start`}
        >
          <nav className="space-y-1">
            {NAV.map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  setSection(item.id)
                  setSidebarOpen(false)
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  section === item.id
                    ? 'bg-[#ef233c]/15 text-white border border-[#ef233c]/30'
                    : 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              >
                <item.icon className={`w-4 h-4 ${section === item.id ? 'text-[#ef233c]' : ''}`} />
                {item.label}
                {item.id === 'notifications' && unread > 0 && (
                  <span className="ml-auto bg-[#ef233c] text-white text-[10px] font-bold rounded-full px-1.5 py-0.5">{unread}</span>
                )}
              </button>
            ))}
          </nav>
        </aside>

        {/* Content */}
        <main className="flex-1 min-w-0 px-4 sm:px-6 py-6">
          {section === 'dashboard' && <DashboardSection onGoTo={(s) => setSection(s as Section)} />}
          {section === 'products' && <ProductsSection />}
          {section === 'sales' && <SalesSection />}
          {section === 'proofs' && <ProofsSection />}
          {section === 'customers' && <CustomersSection />}
          {section === 'bumps' && <BumpsSection />}
          {section === 'tracking' && <TrackingSection />}
          {section === 'agent' && <AgentSection />}
          {section === 'integrations' && <IntegrationsSection />}
          {section === 'subscription' && <SubscriptionSection />}
          {section === 'notifications' && <NotificationsPanel />}
          {section === 'settings' && (
            <div className="space-y-6">
              <ProfilePanel user={user} onUpdated={() => {}} />
              <AgentTeaserCard onOpen={() => setSection('agent')} />
              <AccountSummary />
            </div>
          )}
        </main>
      </div>
      <AppFooter />
    </div>
  )
}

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

function AccountSummary() {
  const [sub, setSub] = useState<Subscription | null>(null)
  const [payments, setPayments] = useState<SubscriptionPayment[]>([])
  useEffect(() => {
    apiGet<{ subscription: Subscription | null; payments: SubscriptionPayment[] }>('/api/profile')
      .then((d) => {
        setSub(d.subscription)
        setPayments(d.payments)
      })
      .catch(() => {})
  }, [])
  return (
    <div className="space-y-4 max-w-2xl">
      <h2 className="text-xl font-bold font-manrope text-white">Conta, assinatura e historico</h2>
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6">
        <SubscriptionBadge subscription={sub} />
        {sub && (
          <p className="text-sm text-zinc-400 mt-3">
            Plano {planLabel(sub.plan)} &middot; valida ate {fmtDate(sub.expiresAt)}
          </p>
        )}
      </div>
      {payments.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] max-h-64 overflow-y-auto thin-scroll">
          {payments.map((p) => (
            <div key={p.id} className="flex items-center justify-between p-3 border-b border-white/5 last:border-0 text-sm">
              <span className="text-zinc-300">
                {planLabel(p.plan)} &middot; {kz(p.amountKz)} &middot; {fmtDate(p.createdAt)}
              </span>
              <StatusBadge status={p.status} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/* ================= Dashboard ================= */

function DashboardSection({ onGoTo }: { onGoTo: (s: string) => void }) {
  const [period, setPeriod] = useState(7)
  const [metrics, setMetrics] = useState<Metrics | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(() => {
    setLoading(true)
    apiGet<Metrics>(`/api/metrics?days=${period}`)
      .then(setMetrics)
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [period])

  useEffect(() => {
    const t = setTimeout(load, 0)
    return () => clearTimeout(t)
  }, [load])

  const chartData = useMemo(
    () =>
      (metrics?.series ?? []).map((s) => ({
        day: s.date.slice(5),
        vendas: s.count,
        receita: s.kz,
      })),
    [metrics],
  )

  const sub = metrics?.subscription ?? null
  const needsPlan = !sub || sub.status === 'EXPIRED' || sub.status === 'SUSPENDED'

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold font-manrope text-white">Visao geral</h2>
          <p className="text-sm text-zinc-500">Acompanha as tuas vendas, encomendas, produtos e resultados num unico painel.</p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={String(period)} onValueChange={(v) => setPeriod(Number(v))}>
            <SelectTrigger className="w-40 bg-white/5 border-white/10 text-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-black border-white/10 text-white">
              <SelectItem value="7">Ultimos 7 dias</SelectItem>
              <SelectItem value="15">Ultimos 15 dias</SelectItem>
              <SelectItem value="30">Ultimos 30 dias</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="icon" className="border-white/10 bg-white/5 text-zinc-300" onClick={load} aria-label="Actualizou">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {needsPlan && (
        <div className="rounded-xl border border-[#ef233c]/50 bg-[#ef233c]/10 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-white font-manrope">Assinatura expirada ou por activar</p>
            <p className="text-sm text-zinc-400">Renova o teu plano para continuar a vender sem interrupcoes.</p>
          </div>
          <Button className="bg-[#ef233c] hover:bg-red-700 text-white" onClick={() => onGoTo('subscription')}>
            Gerir assinatura
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Vendas aprovadas no periodo" value={kz(metrics?.approvedKz ?? 0)} hint={`${metrics?.approvedCount ?? 0} encomendas aprovadas`} icon={TrendingUp} />
        <StatCard label="Encomendas registadas" value={String(metrics?.ordersCount ?? 0)} hint="No periodo seleccionado" icon={ShoppingCart} />
        <StatCard label="Comprovativos por aprovar" value={String(metrics?.pendingCount ?? 0)} hint="Pendentes ou em analise" icon={FileText} />
        <StatCard label="Produtos no catalogo" value={String(metrics?.productsCount ?? 0)} hint={`${metrics?.bumpsCount ?? 0} order bumps`} icon={Package} />
      </div>

      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6">
        <h3 className="font-semibold font-manrope text-white mb-4">
          Vendas dos ultimos {period} dias
        </h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id="rivoRed" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ef233c" stopOpacity={0.5} />
                  <stop offset="100%" stopColor="#ef233c" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis dataKey="day" tick={{ fill: '#71717a', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: '#71717a', fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} width={30} />
              <ChartTooltip
                contentStyle={{ background: '#000', border: '1px solid rgba(239,35,60,0.4)', borderRadius: 12, color: '#fff' }}
                labelStyle={{ color: '#a1a1aa' }}
              />
              <Area type="monotone" dataKey="vendas" stroke="#ef233c" strokeWidth={2} fill="url(#rivoRed)" name="Vendas aprovadas" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6">
          <h3 className="font-semibold font-manrope text-white mb-4">Melhores produtos</h3>
          {(metrics?.topProducts ?? []).length === 0 ? (
            <p className="text-sm text-zinc-500">Ainda sem vendas aprovadas neste periodo.</p>
          ) : (
            <div className="space-y-3">
              {metrics?.topProducts.map((p) => (
                <div key={p.title} className="flex items-center justify-between text-sm">
                  <span className="text-zinc-300 truncate pr-3">{p.title}</span>
                  <span className="text-white font-semibold font-manrope whitespace-nowrap">
                    {kz(p.kz)} <span className="text-zinc-500 font-normal">({p.count})</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6">
          <h3 className="font-semibold font-manrope text-white mb-4">Encomendas recentes</h3>
          {(metrics?.recentOrders ?? []).length === 0 ? (
            <p className="text-sm text-zinc-500">Ainda nao tens encomendas.</p>
          ) : (
            <div className="space-y-3 max-h-60 overflow-y-auto thin-scroll">
              {metrics?.recentOrders.map((o) => (
                <div key={o.id} className="flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="text-zinc-300 truncate">
                      #{o.number} &middot; {o.productTitle}
                    </p>
                    <p className="text-xs text-zinc-600">{o.buyerName}</p>
                  </div>
                  <StatusBadge status={o.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/* ================= Produtos ================= */

const emptyProductForm = {
  id: '',
  title: '',
  headline: '',
  category: 'Infoproduto',
  productType: 'EBOOK',
  description: '',
  priceKz: '',
  promoPriceKz: '',
  deliveryLink: '',
  coverUrl: null as string | null,
  bannerUrl: null as string | null,
  fileUrl: null as string | null,
  fileName: '' as string | null,
  checkoutHeadline: '',
  checkoutSubtext: '',
  paypayReference: '',
  ekwanzaReference: '',
  countdownEnabled: true,
  countdownMinutes: '15',
  showBumps: true,
  badgeText: '',
  guaranteeText: '',
  active: true,
}

const WIZARD_STEPS = ['Identidade', 'Precos', 'Imagens', 'Entrega', 'Checkout', 'Revisao'] as const

function checkoutUrl(p: { id: string; slug?: string | null }) {
  if (typeof window === 'undefined') return ''
  return `${window.location.origin}/p/${p.slug ?? p.id}`
}

/* Upload de imagem com drag & drop, preview e remocao. */
function ImageUploadField({
  label,
  value,
  onChange,
  hint,
  maxMb = 5,
}: {
  label: string
  value: string | null
  onChange: (dataUrl: string | null) => void
  hint?: string
  maxMb?: number
}) {
  const { toast } = useToast()
  const [drag, setDrag] = useState(false)
  const [busy, setBusy] = useState(false)

  async function handleFile(file: File) {
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Envia uma imagem (JPG, PNG ou WEBP)', variant: 'destructive' })
      return
    }
    if (file.size > maxMb * 1024 * 1024) {
      toast({ title: `A imagem nao pode exceder ${maxMb} MB`, variant: 'destructive' })
      return
    }
    setBusy(true)
    try {
      // Compress client-side, then store on the server via chunked upload so
      // the DB keeps only a short URL (fast page loads, no 502 payloads).
      const normalized = await imageToNormalizedDataUrl(file, 1600)
      const blob = await (await fetch(normalized)).blob()
      const compressed = new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' })
      const res = await uploadFileChunked(compressed, 'IMAGE')
      onChange(res.url)
    } catch {
      toast({ title: 'Nao foi possivel carregar a imagem', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {value ? (
        <div className="rounded-lg border border-white/10 bg-black/40 p-2 relative group">
          <img src={value} alt={label} className="h-28 w-full object-cover rounded-md" />
          <div className="absolute top-3 right-3 flex gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
            <label className="bg-black/80 border border-white/20 text-zinc-200 text-xs px-2 py-1 rounded cursor-pointer hover:bg-black">
              Substituir
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void handleFile(f)
                }}
              />
            </label>
            <button
              type="button"
              className="bg-black/80 border border-red-900 text-red-300 text-xs px-2 py-1 rounded hover:bg-black"
              onClick={() => onChange(null)}
            >
              Remover
            </button>
          </div>
        </div>
      ) : (
        <label
          onDragOver={(e) => {
            e.preventDefault()
            setDrag(true)
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDrag(false)
            const f = e.dataTransfer.files?.[0]
            if (f) void handleFile(f)
          }}
          className={`flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed p-5 cursor-pointer text-center transition-colors ${
            drag ? 'border-[#ef233c] bg-[#ef233c]/10' : 'border-white/20 hover:border-[#ef233c]'
          }`}
        >
          {busy ? <Loader2 className="w-5 h-5 text-[#ef233c] animate-spin" /> : <UploadCloud className="w-5 h-5 text-[#ef233c]" />}
          <span className="text-xs text-zinc-400">Arrasta a imagem aqui ou toca para escolher (ate {maxMb} MB)</span>
          {hint && <span className="text-[10px] text-zinc-600">{hint}</span>}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void handleFile(f)
            }}
          />
        </label>
      )}
    </div>
  )
}

export function ProductsSection({ adminView = false }: { adminView?: boolean }) {
  const { toast } = useToast()
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [form, setForm] = useState({ ...emptyProductForm })
  const [step, setStep] = useState(1)
  const [saving, setSaving] = useState(false)
  const [uploadingPct, setUploadingPct] = useState<number | null>(null)

  async function load() {
    setLoading(true)
    try {
      const data = await apiGet<{ products: Product[] }>(adminView ? '/api/products?scope=all' : '/api/products')
      setProducts(data.products)
    } catch (e) {
      toast({ title: 'Erro ao carregar produtos', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()

  }, [])

  function openNew() {
    setForm({ ...emptyProductForm })
    setStep(1)
    setDialogOpen(true)
  }

  function openEdit(p: Product) {
    setForm({
      id: p.id,
      title: p.title,
      headline: p.headline ?? '',
      category: p.category,
      productType: p.productType,
      description: p.description ?? '',
      priceKz: String(p.priceKz),
      promoPriceKz: p.promoPriceKz ? String(p.promoPriceKz) : '',
      deliveryLink: p.deliveryLink ?? '',
      coverUrl: p.coverUrl,
      bannerUrl: p.bannerUrl,
      fileUrl: p.fileUrl ?? null,
      fileName: p.fileName ?? null,
      checkoutHeadline: p.checkoutHeadline ?? '',
      checkoutSubtext: p.checkoutSubtext ?? '',
      paypayReference: p.paypayReference ?? '',
      ekwanzaReference: p.ekwanzaReference ?? '',
      countdownEnabled: p.countdownEnabled ?? true,
      countdownMinutes: String(p.countdownMinutes ?? 15),
      showBumps: p.showBumps ?? true,
      badgeText: p.badgeText ?? '',
      guaranteeText: p.guaranteeText ?? '',
      active: p.active,
    })
    setStep(1)
    setDialogOpen(true)
  }

  async function handleProductFile(file: File) {
    if (file.size > 50 * 1024 * 1024) {
      toast({ title: 'O ficheiro nao pode exceder 50 MB', variant: 'destructive' })
      return
    }
    setUploadingPct(0)
    try {
      const res = await uploadFileChunked(file, 'PRODUCT_FILE', (pct) => setUploadingPct(pct))
      setForm((f) => ({ ...f, fileUrl: res.url, fileName: res.fileName }))
      toast({ title: 'Ficheiro carregado com seguranca.', description: 'Guardado de forma privada. O comprador so recebe acesso depois de aprovar o pagamento.' })
    } catch (e) {
      toast({ title: 'Nao foi possivel carregar o ficheiro', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setUploadingPct(null)
    }
  }

  async function save() {
    setSaving(true)
    try {
      const payload = {
        title: form.title,
        headline: form.headline,
        category: form.category,
        productType: form.productType,
        description: form.description,
        priceKz: Number(form.priceKz),
        promoPriceKz: form.promoPriceKz ? Number(form.promoPriceKz) : null,
        deliveryLink: normalizeDeliveryLink(form.deliveryLink),
        coverUrl: form.coverUrl,
        bannerUrl: form.bannerUrl,
        fileUrl: form.fileUrl,
        fileName: form.fileName,
        checkoutHeadline: form.checkoutHeadline,
        checkoutSubtext: form.checkoutSubtext,
        paypayReference: form.paypayReference,
        ekwanzaReference: form.ekwanzaReference,
        countdownEnabled: form.countdownEnabled,
        countdownMinutes: Number(form.countdownMinutes) || 15,
        showBumps: form.showBumps,
        badgeText: form.badgeText,
        guaranteeText: form.guaranteeText,
        active: form.active,
      }
      if (form.id) {
        await apiSend(`/api/products/${form.id}`, 'PATCH', payload)
        toast({ title: 'Produto actualizado' })
      } else {
        const res = await apiSend<{ ok: boolean; product: Product }>('/api/products', 'POST', payload)
        toast({ title: 'Produto publicado', description: `Link do checkout: ${checkoutUrl(res.product)}` })
      }
      setDialogOpen(false)
      await load()
    } catch (e) {
      toast({ title: 'Erro ao guardar', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  async function toggleActive(p: Product) {
    await apiSend(`/api/products/${p.id}`, 'PATCH', { active: !p.active })
    await load()
  }

  async function remove(p: Product) {
    await apiSend(`/api/products/${p.id}`, 'DELETE')
    toast({ title: 'Produto removido' })
    await load()
  }

  function copyCheckoutLink(p: Product) {
    const url = checkoutUrl(p)
    void navigator.clipboard
      .writeText(url)
      .then(() => toast({ title: 'Link do checkout copiado.', description: url }))
      .catch(() => toast({ title: 'Nao foi possivel copiar o link.', variant: 'destructive' }))
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold font-manrope text-white">Produtos</h2>
          <p className="text-sm text-zinc-500">Gere os teus produtos digitais e respectivas ofertas.</p>
        </div>
        <Button className="bg-[#ef233c] hover:bg-red-700 text-white" onClick={openNew}>
          <Plus className="w-4 h-4 mr-1" /> Novo produto
        </Button>
      </div>

      {adminView ? (
        <p className="text-xs text-zinc-500">A ver todas as lojas da plataforma. O produto e criado em nome da tua conta de administrador.</p>
      ) : null}

      {loading ? (
        <p className="text-sm text-zinc-500">A carregar produtos...</p>
      ) : products.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 p-12 text-center">
          <Package className="w-10 h-10 text-zinc-700 mx-auto mb-3" />
          <p className="text-zinc-400 font-medium">Ainda nao tens produtos</p>
          <p className="text-sm text-zinc-600 mt-1 mb-5">Adiciona o teu primeiro produto e comeca a vender hoje.</p>
          <Button className="bg-[#ef233c] hover:bg-red-700 text-white" onClick={openNew}>
            Criar primeiro produto
          </Button>
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] max-h-[36rem] overflow-y-auto thin-scroll">
          {products.map((p) => (
            <div key={p.id} className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 border-b border-white/5 last:border-0">
              {p.coverUrl?.startsWith('data:image') ? (

                <img src={p.coverUrl} alt={`Capa de ${p.title}`} className="w-14 h-14 rounded-lg object-cover border border-white/10" />
              ) : (
                <div className="w-14 h-14 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center">
                  <Package className="w-5 h-5 text-zinc-600" />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-semibold text-white font-manrope truncate">{p.title}</p>
                  {adminView && p.sellerName ? (
                    <Badge variant="outline" className="border-white/15 text-zinc-500 text-[10px]">{p.sellerName}</Badge>
                  ) : null}
                  <Badge variant="outline" className="border-white/15 text-zinc-400 text-[10px]">
                    {p.category}
                  </Badge>
                  {p.active ? (
                    <Badge className="bg-[#ef233c]/15 text-red-200 border border-[#ef233c]/40 text-[10px]">Activo</Badge>
                  ) : (
                    <Badge variant="outline" className="border-white/15 text-zinc-500 text-[10px]">Inactivo</Badge>
                  )}
                </div>
                <p className="text-sm text-zinc-400 mt-0.5">
                  {kz(p.promoPriceKz ?? p.priceKz)}
                  {p.promoPriceKz ? <span className="text-zinc-600 line-through ml-2">{kz(p.priceKz)}</span> : null}
                  <span className="text-zinc-600 ml-3">
                    {p._count?.orders ?? 0} encomendas &middot; {p._count?.bumps ?? 0} bumps
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Switch checked={p.active} onCheckedChange={() => void toggleActive(p)} aria-label="Activar produto" />
                <Button variant="ghost" size="icon" className="text-zinc-400 hover:text-white" onClick={() => window.open(checkoutUrl(p), '_blank')} aria-label="Abrir checkout">
                  <Eye className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="icon" className="text-zinc-400 hover:text-white" onClick={() => copyCheckoutLink(p)} aria-label="Copiar link do checkout">
                  <Link2 className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="icon" className="text-zinc-400 hover:text-white" onClick={() => openEdit(p)} aria-label="Editar produto">
                  <Pencil className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="icon" className="text-zinc-500 hover:text-red-400" onClick={() => void remove(p)} aria-label="Remover produto">
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="bg-black border-white/10 text-white max-w-3xl max-h-[88vh] overflow-y-auto thin-scroll">
          <DialogHeader>
            <DialogTitle className="font-manrope">{form.id ? 'Editar produto' : 'Novo produto'}</DialogTitle>
          </DialogHeader>

          {/* Progresso do assistente */}
          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto thin-scroll pb-1">
            {WIZARD_STEPS.map((label, i) => {
              const n = i + 1
              const done = n < step
              const current = n === step
              return (
                <div key={label} className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => done && setStep(n)}
                    className={`flex items-center gap-1.5 ${done ? 'cursor-pointer' : 'cursor-default'}`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold border ${
                        current
                          ? 'bg-[#ef233c] border-[#ef233c] text-white'
                          : done
                            ? 'bg-[#ef233c]/20 border-[#ef233c]/50 text-red-200'
                            : 'border-white/15 text-zinc-600'
                      }`}
                    >
                      {done ? <Check className="w-3 h-3" /> : n}
                    </span>
                    <span className={`text-[11px] whitespace-nowrap ${current ? 'text-white font-semibold' : done ? 'text-zinc-300' : 'text-zinc-600'}`}>
                      {label}
                    </span>
                  </button>
                  {n < WIZARD_STEPS.length && <span className="w-4 h-px bg-white/10" />}
                </div>
              )
            })}
          </div>

          <div className="min-h-[320px]">
            {step === 1 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Titulo *</Label>
                  <Input className="bg-white/5 border-white/10" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ex.: Curso de vendas pelo WhatsApp" />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Headline do catalogo (opcional)</Label>
                  <Input className="bg-white/5 border-white/10" value={form.headline} onChange={(e) => setForm({ ...form, headline: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label>Categoria</Label>
                  <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                    <SelectTrigger className="bg-white/5 border-white/10 text-white"><SelectValue /></SelectTrigger>
                    <SelectContent className="bg-black border-white/10 text-white">
                      {CATEGORY_OPTIONS.map((c) => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Tipo</Label>
                  <Select value={form.productType} onValueChange={(v) => setForm({ ...form, productType: v })}>
                    <SelectTrigger className="bg-white/5 border-white/10 text-white"><SelectValue /></SelectTrigger>
                    <SelectContent className="bg-black border-white/10 text-white">
                      {PRODUCT_TYPE_OPTIONS.map((t) => (
                        <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Descricao</Label>
                  <Textarea className="bg-white/5 border-white/10 min-h-24" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                </div>
                <div className="flex items-center justify-between sm:col-span-2">
                  <Label>Produto activo (visivel no catalogo)</Label>
                  <Switch checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} />
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Preco (Kz) *</Label>
                  <Input type="number" className="bg-white/5 border-white/10" value={form.priceKz} onChange={(e) => setForm({ ...form, priceKz: e.target.value })} placeholder="7500" />
                </div>
                <div className="space-y-1.5">
                  <Label>Preco promocional (Kz, opcional)</Label>
                  <Input type="number" className="bg-white/5 border-white/10" value={form.promoPriceKz} onChange={(e) => setForm({ ...form, promoPriceKz: e.target.value })} placeholder="5000" />
                  <p className="text-[11px] text-zinc-600">Se definido, o checkout usa este preco e mostra o antigo riscado.</p>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ImageUploadField
                  label="Capa do produto"
                  value={form.coverUrl}
                  onChange={(url) => setForm((f) => ({ ...f, coverUrl: url }))}
                  hint="Aparece no catalogo e no checkout"
                  maxMb={5}
                />
                <ImageUploadField
                  label="Banner do checkout"
                  value={form.bannerUrl}
                  onChange={(url) => setForm((f) => ({ ...f, bannerUrl: url }))}
                  hint="Aparece no topo do checkout deste produto"
                  maxMb={5}
                />
              </div>
            )}

            {step === 4 && (
              <div className="grid grid-cols-1 gap-4">
                <div className="space-y-1.5">
                  <Label>Ficheiro do produto (ebook PDF, ZIP, EPUB — ate 50 MB)</Label>
                  {uploadingPct !== null && (
                    <div className="rounded-lg border border-[#ef233c]/40 bg-[#ef233c]/[0.06] p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs text-zinc-300">
                        <span className="flex items-center gap-2">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ef233c]" /> A enviar de forma segura...
                        </span>
                        <span className="font-semibold text-white">{uploadingPct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div className="h-full bg-[#ef233c] transition-all duration-200" style={{ width: `${uploadingPct}%` }} />
                      </div>
                    </div>
                  )}
                  {uploadingPct === null && (form.fileUrl ? (
                    <div className="rounded-lg border border-white/10 bg-black/40 p-3 flex items-center justify-between">
                      <p className="text-sm text-zinc-300 truncate pr-3">{form.fileName ?? 'ficheiro carregado'}</p>
                      <div className="flex gap-1.5 shrink-0">
                        <label className="bg-white/5 border border-white/20 text-zinc-200 text-xs px-2 py-1 rounded cursor-pointer hover:bg-white/10">
                          Substituir
                          <input type="file" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleProductFile(f) }} />
                        </label>
                        <button
                          className="bg-white/5 border border-red-900 text-red-300 text-xs px-2 py-1 rounded hover:bg-white/10"
                          onClick={() => setForm((f) => ({ ...f, fileUrl: null, fileName: null }))}
                        >
                          Remover
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-white/20 p-6 cursor-pointer hover:border-[#ef233c] transition-colors text-center">
                      <UploadCloud className="w-6 h-6 text-[#ef233c]" />
                      <span className="text-sm text-zinc-400">Toca para carregar o ficheiro privado de entrega</span>
                      <input type="file" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleProductFile(f) }} />
                    </label>
                  ))}
                  <p className="text-[11px] text-zinc-600">Guardado de forma privada. O comprador so recebe acesso depois de aprovares o pagamento.</p>
                </div>
                <div className="space-y-1.5">
                  <Label>Ou ligacao externa de entrega (HTTPS, opcional)</Label>
                  <Input className="bg-white/5 border-white/10" value={form.deliveryLink} onChange={(e) => setForm({ ...form, deliveryLink: e.target.value })} placeholder="https://drive.google.com/..." />
                  <p className="text-[11px] text-zinc-600">Alternativa ao ficheiro: Google Drive, area de membros, etc. So e revelada apos aprovacao.</p>
                </div>
              </div>
            )}

            {step === 5 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Headline exclusiva do checkout (opcional)</Label>
                  <Input className="bg-white/5 border-white/10" value={form.checkoutHeadline} onChange={(e) => setForm({ ...form, checkoutHeadline: e.target.value })} placeholder="Ex.: Ultimas vagas com desconto" />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Frase de apoio no checkout (opcional)</Label>
                  <Input className="bg-white/5 border-white/10" value={form.checkoutSubtext} onChange={(e) => setForm({ ...form, checkoutSubtext: e.target.value })} placeholder="Ex.: Acesso imediato apos aprovacao do pagamento" />
                </div>
                <div className="rounded-lg border border-white/10 bg-white/[0.02] p-4 sm:col-span-2 space-y-3">
                  <div>
                    <Label>Pagamento por referencia</Label>
                    <p className="text-[11px] text-zinc-600 mt-0.5">
                      Entidades fixas da plataforma — PayPay <span className="text-white font-semibold">10116</span> · E-Kwanza{' '}
                      <span className="text-white font-semibold">525</span>. Define abaixo a referencia que o comprador vai pagar.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label>Referencia PayPay</Label>
                      <Input
                        className="bg-white/5 border-white/10"
                        value={form.paypayReference}
                        onChange={(e) => setForm({ ...form, paypayReference: e.target.value })}
                        placeholder="Ex.: 912345678"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Referencia E-Kwanza</Label>
                      <Input
                        className="bg-white/5 border-white/10"
                        value={form.ekwanzaReference}
                        onChange={(e) => setForm({ ...form, ekwanzaReference: e.target.value })}
                        placeholder="Ex.: 912345678"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-zinc-600">
                    Se deixares vazio, a RIVO gera uma referencia automatica por encomenda. O nome do titular nunca e mostrado ao comprador.
                  </p>
                </div>
                <div className="rounded-lg border border-white/10 bg-white/[0.02] p-4 sm:col-span-2 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label>Countdown no checkout</Label>
                      <p className="text-[11px] text-zinc-600">Barra de tempo para criar urgencia na pagina de pagamento.</p>
                    </div>
                    <Switch checked={form.countdownEnabled} onCheckedChange={(v) => setForm({ ...form, countdownEnabled: v })} />
                  </div>
                  {form.countdownEnabled && (
                    <div className="flex items-center gap-3">
                      <Label className="shrink-0">Duracao (minutos)</Label>
                      <Input type="number" className="bg-white/5 border-white/10 w-28" value={form.countdownMinutes} onChange={(e) => setForm({ ...form, countdownMinutes: e.target.value })} />
                      <span className="text-[11px] text-zinc-600">3 a 180 minutos</span>
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.02] p-4 sm:col-span-2">
                  <div>
                    <Label>Mostrar order bumps no checkout</Label>
                    <p className="text-[11px] text-zinc-600">As ofertas complementares ficam visiveis antes do pagamento.</p>
                  </div>
                  <Switch checked={form.showBumps} onCheckedChange={(v) => setForm({ ...form, showBumps: v })} />
                </div>
                <div className="space-y-1.5">
                  <Label>Texto do selo de confianca (opcional)</Label>
                  <Input className="bg-white/5 border-white/10" value={form.badgeText} onChange={(e) => setForm({ ...form, badgeText: e.target.value })} placeholder="Ex.: 7 dias de garantia incondicional" />
                </div>
                <div className="space-y-1.5">
                  <Label>Texto de garantia (opcional)</Label>
                  <Input className="bg-white/5 border-white/10" value={form.guaranteeText} onChange={(e) => setForm({ ...form, guaranteeText: e.target.value })} placeholder="Ex.: Suporte por WhatsApp durante 30 dias" />
                </div>
              </div>
            )}

            {step === 6 && (
              <div className="space-y-4">
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <p><span className="text-zinc-500 text-xs block">Titulo</span>{form.title || '-'}</p>
                  <p><span className="text-zinc-500 text-xs block">Preco</span>{kz(Number(form.priceKz) || 0)}{form.promoPriceKz ? <span className="text-zinc-600 line-through ml-2">{kz(Number(form.promoPriceKz))}</span> : null}</p>
                  <p><span className="text-zinc-500 text-xs block">Imagens</span>{form.coverUrl ? 'capa ok' : 'sem capa'} &middot; {form.bannerUrl ? 'banner ok' : 'sem banner'}</p>
                  <p><span className="text-zinc-500 text-xs block">Entrega</span>{form.fileUrl ? (form.fileName ?? 'ficheiro') : form.deliveryLink ? 'link externo' : 'nenhuma definida'}</p>
                  <p><span className="text-zinc-500 text-xs block">Checkout</span>{form.checkoutHeadline ? 'headline propria' : 'headline padrao'} &middot; countdown {form.countdownEnabled ? `${form.countdownMinutes} min` : 'desligado'} &middot; bumps {form.showBumps ? 'visiveis' : 'escondidos'}</p>
                  <p><span className="text-zinc-500 text-xs block">Pagamento</span>PayPay 10116{form.paypayReference ? ` · ref ${form.paypayReference}` : ' · ref auto'} / E-Kwanza 525{form.ekwanzaReference ? ` · ref ${form.ekwanzaReference}` : ' · ref auto'}</p>
                  <p><span className="text-zinc-500 text-xs block">Estado</span>{form.active ? 'activo no catalogo' : 'inactivo'}</p>
                </div>
                {form.id && (() => {
                  const current = products.find((p) => p.id === form.id)
                  return current ? (
                    <div className="rounded-xl border border-[#ef233c]/40 bg-[#ef233c]/[0.06] p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs uppercase tracking-widest text-zinc-500">Link do checkout</p>
                        <p className="text-sm text-white truncate font-mono">{checkoutUrl(current)}</p>
                      </div>
                      <div className="flex gap-1.5 shrink-0">
                        <Button size="sm" variant="outline" className="border-white/15 bg-white/5 text-zinc-200" onClick={() => window.open(checkoutUrl(current), '_blank')}>
                          <Eye className="w-3.5 h-3.5 mr-1" /> Abrir
                        </Button>
                        <Button size="sm" className="bg-[#ef233c] hover:bg-red-700 text-white" onClick={() => copyCheckoutLink(current)}>
                          <Link2 className="w-3.5 h-3.5 mr-1" /> Copiar
                        </Button>
                      </div>
                    </div>
                  ) : null
                })()}
                {!form.id && (
                  <p className="text-xs text-zinc-500">Ao publicar, a RIVO gera automaticamente um link curto e bonito (ex.: /p/2QnFf8T5) para partilhares em campanhas.</p>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/10">
            <Button variant="outline" className="border-white/15 bg-white/5 text-zinc-300" disabled={step === 1} onClick={() => setStep((s) => Math.max(1, s - 1))}>
              Voltar
            </Button>
            {step < WIZARD_STEPS.length ? (
              <Button
                className="bg-[#ef233c] hover:bg-red-700 text-white"
                onClick={() => {
                  if (step === 1 && form.title.trim().length < 3) {
                    toast({ title: 'Define o titulo do produto (minimo 3 caracteres)', variant: 'destructive' })
                    return
                  }
                  if (step === 2 && (!Number(form.priceKz) || Number(form.priceKz) <= 0)) {
                    toast({ title: 'Define um preco maior que zero', variant: 'destructive' })
                    return
                  }
                  if (step === 4 && form.deliveryLink.trim() && !normalizeDeliveryLink(form.deliveryLink)) {
                    toast({ title: 'Link de entrega invalido', description: 'Usa um endereco real, ex.: https://drive.google.com/file/...', variant: 'destructive' })
                    return
                  }
                  setStep((s) => Math.min(WIZARD_STEPS.length, s + 1))
                }}
              >
                Continuar
              </Button>
            ) : (
              <Button className="bg-[#ef233c] hover:bg-red-700 text-white" disabled={saving} onClick={save}>
                {saving ? 'A guardar...' : form.id ? 'Guardar alteracoes' : 'Publicar produto'}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/* ================= Vendas ================= */

function SalesSection() {
  const { toast } = useToast()
  const [orders, setOrders] = useState<OrderRow[]>([])
  const [loading, setLoading] = useState(true)
  const [days, setDays] = useState('30')
  const [status, setStatus] = useState('all')
  const [q, setQ] = useState('')
  const [detail, setDetail] = useState<OrderFull | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [acting, setActing] = useState(false)

  async function load() {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (Number(days) > 0) params.set('days', days)
      if (status !== 'all') params.set('status', status)
      if (q.trim()) params.set('q', q.trim())
      const data = await apiGet<{ orders: OrderRow[] }>(`/api/orders?${params.toString()}`)
      setOrders(data.orders)
    } catch (e) {
      toast({ title: 'Erro ao carregar vendas', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()

  }, [days, status])

  async function openDetail(id: string) {
    const data = await apiGet<{ order: OrderFull }>(`/api/orders/${id}`)
    setDetail(data.order)
    setRejectReason('')
  }

  async function act(action: 'approve' | 'reject') {
    if (!detail) return
    setActing(true)
    try {
      await apiSend(`/api/orders/${detail.id}`, 'PATCH', { action, reason: rejectReason })
      toast({
        title: action === 'approve' ? 'Pagamento confirmado manualmente.' : 'Pagamento marcado como nao confirmado.',
        description: action === 'approve' ? 'O comprador ja pode aceder ao produto.' : 'O comprador vera a mensagem de erro na pagina da encomenda.',
      })
      setDetail(null)
      await load()
    } catch (e) {
      toast({ title: 'Erro', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setActing(false)
    }
  }

  function exportCsv() {
    downloadCsv(
      'rivo-vendas.csv',
      orders.map((o) => ({
        Numero: o.number,
        Produto: o.productTitle,
        Comprador: o.buyerName,
        Email: o.buyerEmail,
        Valor: o.totalKz,
        Estado: statusLabel(o.status),
        Metodo: providerLabel(o.provider),
        Data: fmtDateTime(o.createdAt),
      })),
    )
  }

  const approvedKz = orders.filter((o) => o.status === 'APPROVED').reduce((acc, o) => acc + o.totalKz, 0)

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold font-manrope text-white">Vendas</h2>
          <p className="text-sm text-zinc-500">
            {orders.length} encomendas &middot; {kz(approvedKz)} aprovadas no periodo
          </p>
        </div>
        <Button variant="outline" size="sm" className="border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10" onClick={exportCsv}>
          <Download className="w-4 h-4 mr-1" /> Exportar CSV
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-600 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            className="bg-white/5 border-white/10 pl-9"
            placeholder="Pesquisar por numero, cliente, email ou produto"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
          />
        </div>
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger className="w-full sm:w-44 bg-white/5 border-white/10 text-white"><SelectValue /></SelectTrigger>
          <SelectContent className="bg-black border-white/10 text-white">
            <SelectItem value="7">Ultimos 7 dias</SelectItem>
            <SelectItem value="15">Ultimos 15 dias</SelectItem>
            <SelectItem value="30">Ultimos 30 dias</SelectItem>
            <SelectItem value="0">Todo o periodo</SelectItem>
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-full sm:w-48 bg-white/5 border-white/10 text-white"><SelectValue /></SelectTrigger>
          <SelectContent className="bg-black border-white/10 text-white">
            <SelectItem value="all">Todos os estados</SelectItem>
            <SelectItem value="PENDING">Aguarda pagamento</SelectItem>
            <SelectItem value="PROOF_SENT">Comprovativo em analise</SelectItem>
            <SelectItem value="APPROVED">Aprovadas</SelectItem>
            <SelectItem value="REJECTED">Nao confirmadas</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {loading ? (
        <p className="text-sm text-zinc-500">A carregar vendas...</p>
      ) : orders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 p-12 text-center">
          <ShoppingCart className="w-10 h-10 text-zinc-700 mx-auto mb-3" />
          <p className="text-zinc-400">Apenas encomendas com pagamento aprovado aparecem nos totais. Nenhuma encomenda encontrada com estes filtros.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] max-h-[34rem] overflow-y-auto thin-scroll">
          {orders.map((o) => (
            <button
              key={o.id}
              onClick={() => void openDetail(o.id)}
              className="w-full flex items-center gap-3 p-4 border-b border-white/5 last:border-0 text-left hover:bg-white/[0.03] transition-colors"
            >
              <span className="text-xs text-zinc-600 font-mono w-14 shrink-0">#{o.number}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white font-medium truncate">{o.productTitle}</p>
                <p className="text-xs text-zinc-500 truncate">{o.buyerName} &middot; {o.buyerEmail}</p>
              </div>
              <span className="text-sm text-white font-semibold font-manrope whitespace-nowrap">{kz(o.totalKz)}</span>
              <StatusBadge status={o.status} />
              <span className="text-xs text-zinc-600 whitespace-nowrap hidden sm:block">{fmtDate(o.createdAt)}</span>
            </button>
          ))}
        </div>
      )}

      <Dialog open={Boolean(detail)} onOpenChange={(v) => !v && setDetail(null)}>
        <DialogContent className="bg-black border-white/10 text-white max-w-xl max-h-[85vh] overflow-y-auto thin-scroll">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle className="font-manrope flex items-center gap-3">
                  Encomenda #{detail.number} <StatusBadge status={detail.status} />
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-3 text-zinc-300">
                  <div><p className="text-zinc-600 text-xs">Produto</p>{detail.productTitle ?? ''}</div>
                  <div><p className="text-zinc-600 text-xs">Total</p><span className="font-bold text-white font-manrope">{kz(detail.totalKz)}</span></div>
                  <div><p className="text-zinc-600 text-xs">Comprador</p>{detail.buyerName}</div>
                  <div><p className="text-zinc-600 text-xs">Email / Telefone</p>{detail.buyerEmail} {detail.buyerPhone ? ` / ${detail.buyerPhone}` : ''}</div>
                  <div><p className="text-zinc-600 text-xs">Metodo</p>{providerLabel(detail.provider)}</div>
                  <div><p className="text-zinc-600 text-xs">Dados de pagamento</p>Entidade {detail.entity} / Ref. {detail.reference}</div>
                  <div><p className="text-zinc-600 text-xs">Criada</p>{fmtDateTime(detail.createdAt)}</div>
                  <div><p className="text-zinc-600 text-xs">Revista</p>{detail.reviewedAt ? fmtDateTime(detail.reviewedAt) : '-'}</div>
                </div>

                {(detail.utmSource || detail.utmMedium || detail.utmCampaign || detail.srcParam || detail.sckParam) && (
                  <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
                    <p className="text-xs uppercase tracking-widest text-zinc-500 mb-2 font-manrope">Origem (UTM)</p>
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      {detail.utmSource && <Badge variant="outline" className="border-white/15 text-zinc-400">utm_source: {detail.utmSource}</Badge>}
                      {detail.utmMedium && <Badge variant="outline" className="border-white/15 text-zinc-400">utm_medium: {detail.utmMedium}</Badge>}
                      {detail.utmCampaign && <Badge variant="outline" className="border-white/15 text-zinc-400">utm_campaign: {detail.utmCampaign}</Badge>}
                      {detail.utmContent && <Badge variant="outline" className="border-white/15 text-zinc-400">utm_content: {detail.utmContent}</Badge>}
                      {detail.utmTerm && <Badge variant="outline" className="border-white/15 text-zinc-400">utm_term: {detail.utmTerm}</Badge>}
                      {detail.srcParam && <Badge variant="outline" className="border-white/15 text-zinc-400">src: {detail.srcParam}</Badge>}
                      {detail.sckParam && <Badge variant="outline" className="border-white/15 text-zinc-400">sck: {detail.sckParam}</Badge>}
                    </div>
                  </div>
                )}

                {detail.rejectReason && (
                  <div className="rounded-lg border border-red-900 bg-red-950/40 p-3 text-red-200 text-xs">
                    Motivo da nao confirmacao: {detail.rejectReason}
                  </div>
                )}

                {detail.proofUrl && detail.proofUrl.startsWith('data:image') && (
                  <AiAnalysisPanel order={detail} onChanged={() => void openDetail(detail.id)} />
                )}

                {detail.proofUrl && (
                  <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
                    <p className="text-xs uppercase tracking-widest text-zinc-500 mb-2 font-manrope">
                      Comprovativo {detail.proofName ? `(${detail.proofName})` : ''}
                    </p>
                    {detail.proofUrl.startsWith('data:image') ? (

                      <img src={detail.proofUrl} alt="Comprovativo de pagamento" className="max-h-64 rounded-lg border border-white/10" />
                    ) : (
                      <a href={detail.proofUrl} target="_blank" rel="noopener noreferrer" className="text-[#ef233c] underline underline-offset-4 text-sm">
                        Abrir comprovativo (PDF)
                      </a>
                    )}
                  </div>
                )}

                <div className="space-y-2 pt-2 border-t border-white/10">
                  <p className="text-xs text-zinc-500">Confere o comprovativo no extrato antes de aprovar. A analise automatica com erro exige revisao humana.</p>
                  {(detail.status === 'PROOF_SENT' || detail.status === 'PENDING' || detail.status === 'REJECTED') && (
                    <>
                      <Input
                        className="bg-white/5 border-white/10"
                        placeholder="Motivo (apenas ao recusar)"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                      />
                      <div className="flex gap-2">
                        <Button className="flex-1 bg-[#ef233c] hover:bg-red-700 text-white" disabled={acting} onClick={() => void act('approve')}>
                          <Check className="w-4 h-4 mr-1" /> Aprovar pagamento
                        </Button>
                        <Button className="flex-1 border border-white/15 bg-white/5 hover:bg-white/10 text-zinc-300" disabled={acting} onClick={() => void act('reject')}>
                          <X className="w-4 h-4 mr-1" /> Recusar
                        </Button>
                      </div>
                    </>
                  )}
                  {detail.status === 'APPROVED' && (
                    <Button variant="outline" className="w-full border-white/15 bg-white/5 text-zinc-300" onClick={() => void act('approve')}>
                      <RefreshCw className="w-4 h-4 mr-1" /> Manter aprovada / Revalidar
                    </Button>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

/* ================= Comprovativos (analise IA) ================= */

export function ProofsSection({ adminView = false }: { adminView?: boolean }) {
  const { toast } = useToast()
  const [orders, setOrders] = useState<OrderRow[]>([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('PROOF_SENT')
  const [detail, setDetail] = useState<OrderFull | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [acting, setActing] = useState(false)

  async function load() {
    setLoading(true)
    try {
      const params = new URLSearchParams({ days: '0' })
      if (adminView) params.set('scope', 'all')
      if (statusFilter !== 'all') params.set('status', statusFilter)
      const data = await apiGet<{ orders: OrderRow[] }>(`/api/orders?${params.toString()}`)
      setOrders(data.orders)
    } catch (e) {
      toast({ title: 'Erro ao carregar comprovativos', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [statusFilter, adminView])

  async function openDetail(id: string) {
    try {
      const data = await apiGet<{ order: OrderFull }>(`/api/orders/${id}`)
      setDetail(data.order)
      setRejectReason('')
    } catch {
      toast({ title: 'Erro ao abrir encomenda', variant: 'destructive' })
    }
  }

  async function act(action: 'approve' | 'reject') {
    if (!detail) return
    setActing(true)
    const num = detail.number
    const buyer = detail.buyerName
    try {
      await apiSend(`/api/orders/${detail.id}`, 'PATCH', { action, reason: rejectReason })
      toast({
        title: action === 'approve' ? `Encomenda #${num} aprovada` : `Encomenda #${num} recusada`,
        description:
          action === 'approve'
            ? `Webhooks, Meta e UTMify disparados. ${buyer} saiu da fila de comprovativos: ve a encomenda em "Comprovativos > Aprovados", em "Encomendas" e o cliente em "Clientes".`
            : `A encomenda saiu da fila "Aguardam analise": encontra-la em "Comprovativos > Recusados" ou com o filtro "Todos".`,
        duration: 8000,
      })
      setDetail(null)
      await load()
    } catch (e) {
      toast({ title: 'Erro', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setActing(false)
    }
  }

  const verdictBadge = (v: string | null | undefined) => {
    if (!v) return null
    return <AiVerdictBadge verdict={v} />
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold font-manrope text-white">Comprovativos</h2>
        <p className="text-sm text-zinc-500">
          {adminView
            ? 'Fila global de comprovativos de todas as lojas, com analise por IA antes de aprovar cada venda.'
            : 'Analisa os comprovativos enviados pelos compradores com ajuda da IA e aprova as vendas com um toque.'}
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-56 bg-white/5 border-white/10 text-white"><SelectValue /></SelectTrigger>
          <SelectContent className="bg-black border-white/10 text-white">
            <SelectItem value="PROOF_SENT">Aguardam analise</SelectItem>
            <SelectItem value="APPROVED">Aprovados</SelectItem>
            <SelectItem value="REJECTED">Recusados</SelectItem>
            <SelectItem value="all">Todos</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" size="icon" className="border-white/10 bg-white/5 text-zinc-300" onClick={() => void load()} aria-label="Actualizar">
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </Button>
      </div>

      {loading ? (
        <p className="text-sm text-zinc-500">A carregar comprovativos...</p>
      ) : orders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 p-12 text-center">
          <FileText className="w-10 h-10 text-zinc-700 mx-auto mb-3" />
          <p className="text-zinc-400 font-medium">Sem comprovativos neste filtro</p>
          <p className="text-sm text-zinc-600 mt-1">Assim que os compradores enviarem comprovativos, aparecem aqui para analise.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] max-h-[34rem] overflow-y-auto thin-scroll">
          {orders.map((o) => (
            <button
              key={o.id}
              onClick={() => void openDetail(o.id)}
              className="w-full flex items-center gap-3 p-4 border-b border-white/5 last:border-0 text-left hover:bg-white/[0.03] transition-colors"
            >
              <span className="text-xs text-zinc-600 font-mono w-14 shrink-0">#{o.number}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white font-medium truncate">
                  {o.productTitle}
                  {adminView && o.sellerName ? <span className="text-zinc-600"> &middot; {o.sellerName}</span> : null}
                </p>
                <p className="text-xs text-zinc-500 truncate">{o.buyerName} &middot; {o.buyerEmail}</p>
              </div>
              <span className="text-sm text-white font-semibold font-manrope whitespace-nowrap">{kz(o.totalKz)}</span>
              {verdictBadge(o.aiVerdict)}
              <StatusBadge status={o.status} />
              <span className="text-xs text-zinc-600 whitespace-nowrap hidden sm:block">{fmtDate(o.createdAt)}</span>
            </button>
          ))}
        </div>
      )}

      <Dialog open={Boolean(detail)} onOpenChange={(v) => !v && setDetail(null)}>
        <DialogContent className="bg-black border-white/10 text-white max-w-xl max-h-[88vh] overflow-y-auto thin-scroll">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle className="font-manrope flex items-center gap-3">
                  Encomenda #{detail.number} <StatusBadge status={detail.status} />
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-3 text-zinc-300">
                  <div><p className="text-zinc-600 text-xs">Produto</p>{detail.productTitle ?? ''}</div>
                  <div><p className="text-zinc-600 text-xs">Total</p><span className="font-bold text-white font-manrope">{kz(detail.totalKz)}</span></div>
                  <div><p className="text-zinc-600 text-xs">Comprador</p>{detail.buyerName}</div>
                  <div><p className="text-zinc-600 text-xs">Email / Telefone</p>{detail.buyerEmail} {detail.buyerPhone ? ` / ${detail.buyerPhone}` : ''}</div>
                  <div><p className="text-zinc-600 text-xs">Metodo</p>{providerLabel(detail.provider)}</div>
                  <div><p className="text-zinc-600 text-xs">Pagamento</p>Ent. {detail.entity} / Ref. {detail.reference}</div>
                  {detail.sellerName && (
                    <div className="col-span-2"><p className="text-zinc-600 text-xs">Vendedor</p>{detail.sellerName}{detail.sellerEmail ? ` (${detail.sellerEmail})` : ''}</div>
                  )}
                </div>

                {detail.proofUrl && detail.proofUrl.startsWith('data:image') && (
                  <AiAnalysisPanel order={detail} onChanged={() => void openDetail(detail.id)} />
                )}

                {detail.proofUrl && (
                  <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
                    <p className="text-xs uppercase tracking-widest text-zinc-500 mb-2 font-manrope">
                      Comprovativo {detail.proofName ? `(${detail.proofName})` : ''}
                    </p>
                    {detail.proofUrl.startsWith('data:image') ? (
                      <img src={detail.proofUrl} alt="Comprovativo de pagamento" className="max-h-72 rounded-lg border border-white/10" />
                    ) : (
                      <a href={detail.proofUrl} target="_blank" rel="noopener noreferrer" className="text-[#ef233c] underline underline-offset-4 text-sm">
                        Abrir comprovativo (PDF)
                      </a>
                    )}
                  </div>
                )}

                {detail.rejectReason && (
                  <div className="rounded-lg border border-red-900 bg-red-950/40 p-3 text-red-200 text-xs">
                    Motivo da recusa: {detail.rejectReason}
                  </div>
                )}

                {(detail.status === 'PROOF_SENT' || detail.status === 'PENDING' || detail.status === 'REJECTED') && (
                  <div className="space-y-2 pt-2 border-t border-white/10">
                    <Input
                      className="bg-white/5 border-white/10"
                      placeholder="Motivo (apenas ao recusar)"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                    />
                    <div className="flex gap-2">
                      <Button className="flex-1 bg-[#ef233c] hover:bg-red-700 text-white" disabled={acting} onClick={() => void act('approve')}>
                        <Check className="w-4 h-4 mr-1" /> Aprovar venda
                      </Button>
                      <Button className="flex-1 border border-white/15 bg-white/5 hover:bg-white/10 text-zinc-300" disabled={acting} onClick={() => void act('reject')}>
                        <X className="w-4 h-4 mr-1" /> Recusar
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

/* ================= Clientes ================= */

export function CustomersSection({ adminView = false }: { adminView?: boolean }) {
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    apiGet<{ customers: Customer[] }>(adminView ? '/api/customers?scope=all' : '/api/customers')
      .then((d) => setCustomers(d.customers))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [adminView])

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold font-manrope text-white">Clientes</h2>
        <p className="text-sm text-zinc-500">
          {adminView
            ? 'Compradores de todas as lojas da plataforma, agregados por email e ordenados por valor gasto.'
            : 'Compradores agregados por email, ordenados por valor gasto.'}
        </p>
      </div>
      {loading ? (
        <p className="text-sm text-zinc-500">A carregar clientes...</p>
      ) : customers.length === 0 ? (
        <p className="text-sm text-zinc-500 rounded-xl border border-dashed border-white/15 p-10 text-center">Ainda nao tens clientes.</p>
      ) : (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] max-h-[34rem] overflow-y-auto thin-scroll">
          {customers.map((c) => (
            <div key={c.email} className="flex items-center gap-3 p-4 border-b border-white/5 last:border-0">
              <div className="w-9 h-9 rounded-full bg-[#ef233c]/15 border border-[#ef233c]/30 flex items-center justify-center text-[#ef233c] font-bold text-sm font-manrope shrink-0">
                {c.name.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white font-medium truncate">{c.name}</p>
                <p className="text-xs text-zinc-500 truncate">{c.email} {c.phone ? ` / ${c.phone}` : ''}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-sm text-white font-semibold font-manrope">{kz(c.totalKz)}</p>
                <p className="text-[11px] text-zinc-600">{c.ordersCount} encomendas ({c.approvedCount} aprovadas)</p>
              </div>
              <span className="text-xs text-zinc-600 hidden md:block w-20 text-right">{fmtDate(c.lastOrderAt)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/* ================= Order Bumps ================= */

export function BumpsSection({ adminView = false }: { adminView?: boolean }) {
  const { toast } = useToast()
  const [products, setProducts] = useState<Product[]>([])
  const [productId, setProductId] = useState('')
  const [bumps, setBumps] = useState<Bump[]>([])
  const [dialogOpen, setDialogOpen] = useState(false)
  const [form, setForm] = useState({ id: '', title: '', description: '', priceKz: '' })

  useEffect(() => {
    apiGet<{ products: Product[] }>(adminView ? '/api/products?scope=all' : '/api/products')
      .then((d) => {
        setProducts(d.products)
        if (d.products.length > 0 && !productId) setProductId(d.products[0].id)
      })
      .catch(() => {})

  }, [adminView])

  const loadBumps = useCallback(async () => {
    if (!productId) return
    const data = await apiGet<{ bumps: Bump[] }>(`/api/bumps?productId=${productId}`)
    setBumps(data.bumps)
  }, [productId])

  useEffect(() => {
    const t = setTimeout(() => void loadBumps(), 0)
    return () => clearTimeout(t)
  }, [loadBumps])

  async function save() {
    try {
      const payload = {
        productId,
        title: form.title,
        description: form.description,
        priceKz: Number(form.priceKz),
        active: true,
      }
      if (form.id) await apiSend(`/api/bumps/${form.id}`, 'PATCH', { title: payload.title, description: payload.description, priceKz: payload.priceKz })
      else await apiSend('/api/bumps', 'POST', payload)
      toast({ title: form.id ? 'Order bump actualizado' : 'Order bump criado' })
      setDialogOpen(false)
      await loadBumps()
    } catch (e) {
      toast({ title: 'Erro', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    }
  }

  async function toggle(b: Bump) {
    await apiSend(`/api/bumps/${b.id}`, 'PATCH', { active: !b.active })
    await loadBumps()
  }

  async function remove(b: Bump) {
    await apiSend(`/api/bumps/${b.id}`, 'DELETE')
    await loadBumps()
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold font-manrope text-white">Order Bumps</h2>
          <p className="text-sm text-zinc-500">Adiciona ofertas complementares ao checkout e aumenta o valor das tuas encomendas.</p>
        </div>
        <Button
          className="bg-[#ef233c] hover:bg-red-700 text-white"
          disabled={!productId}
          onClick={() => {
            setForm({ id: '', title: '', description: '', priceKz: '' })
            setDialogOpen(true)
          }}
        >
          <Plus className="w-4 h-4 mr-1" /> Novo bump
        </Button>
      </div>

      {products.length === 0 ? (
        <p className="text-sm text-zinc-500 rounded-xl border border-dashed border-white/15 p-10 text-center">Cria primeiro um produto para poderes adicionar order bumps.</p>
      ) : (
        <>
          <Select value={productId} onValueChange={setProductId}>
            <SelectTrigger className="w-full sm:w-96 bg-white/5 border-white/10 text-white"><SelectValue placeholder="Escolhe o produto" /></SelectTrigger>
            <SelectContent className="bg-black border-white/10 text-white">
              {products.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.title}
                  {adminView && p.sellerName ? ` — ${p.sellerName}` : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {bumps.length === 0 ? (
            <p className="text-sm text-zinc-500 rounded-xl border border-dashed border-white/15 p-10 text-center">
              Sem order bumps neste produto. Ofertas complementares aparecem no checkout como &quot;Aproveite e adicione&quot;.
            </p>
          ) : (
            <div className="rounded-xl border border-white/10 bg-white/[0.02] max-h-[30rem] overflow-y-auto thin-scroll">
              {bumps.map((b) => (
                <div key={b.id} className="flex items-center gap-3 p-4 border-b border-white/5 last:border-0">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-white font-medium truncate">{b.title}</p>
                    {b.description && <p className="text-xs text-zinc-500 truncate">{b.description}</p>}
                  </div>
                  <span className="text-sm font-semibold text-[#ef233c] font-manrope whitespace-nowrap">{kz(b.priceKz)}</span>
                  <Switch checked={b.active} onCheckedChange={() => void toggle(b)} aria-label="Activar bump" />
                  <Button variant="ghost" size="icon" className="text-zinc-400 hover:text-white" onClick={() => { setForm({ id: b.id, title: b.title, description: b.description ?? '', priceKz: String(b.priceKz) }); setDialogOpen(true) }} aria-label="Editar bump">
                    <Pencil className="w-4 h-4" />
                  </Button>
                  <Button variant="ghost" size="icon" className="text-zinc-500 hover:text-red-400" onClick={() => void remove(b)} aria-label="Remover bump">
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="bg-black border-white/10 text-white max-w-md">
          <DialogHeader>
            <DialogTitle className="font-manrope">{form.id ? 'Editar order bump' : 'Novo order bump'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Titulo *</Label>
              <Input className="bg-white/5 border-white/10" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ex.: Pack de templates" />
            </div>
            <div className="space-y-1.5">
              <Label>Descricao</Label>
              <Textarea className="bg-white/5 border-white/10 min-h-16" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Preco (Kz) *</Label>
              <Input type="number" className="bg-white/5 border-white/10" value={form.priceKz} onChange={(e) => setForm({ ...form, priceKz: e.target.value })} placeholder="2500" />
            </div>
            <Button className="w-full bg-[#ef233c] hover:bg-red-700 text-white" onClick={save}>
              {form.id ? 'Guardar' : 'Criar order bump'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/* ================= Tracking ================= */

export function TrackingSection({ adminView = false }: { adminView?: boolean }) {
  const { toast } = useToast()
  const [integrations, setIntegrations] = useState<Integration[]>([])
  const [pixelId, setPixelId] = useState('')
  const [utmifyToken, setUtmifyToken] = useState('')
  const [utmifyActive, setUtmifyActive] = useState(true)
  const [orders, setOrders] = useState<OrderRow[]>([])

  useEffect(() => {
    if (adminView) {
      apiGet<{ integrations: Integration[] }>('/api/integrations?scope=all')
        .then((d) => setIntegrations(d.integrations))
        .catch(() => {})
      apiGet<{ orders: OrderRow[] }>('/api/orders?days=30&scope=all')
        .then((d) => setOrders(d.orders))
        .catch(() => {})
      return
    }
    apiGet<{ integrations: Integration[] }>('/api/integrations').then((d) => {
      setIntegrations(d.integrations)
      const px = d.integrations.find((i) => i.provider === 'META_PIXEL')
      setPixelId(px?.pixelId ?? '')
      const uf = d.integrations.find((i) => i.provider === 'UTMIFY')
      setUtmifyToken(uf?.accessToken ?? '')
      setUtmifyActive(uf?.active ?? true)
    })
    apiGet<{ orders: OrderRow[] }>('/api/orders?days=30')
      .then((d) => setOrders(d.orders))
      .catch(() => {})
  }, [adminView])

  async function saveTracking() {
    try {
      await apiSend('/api/integrations', 'PUT', {
        integrations: [
          { provider: 'META_PIXEL', pixelId, active: Boolean(pixelId) },
          { provider: 'UTMIFY', accessToken: utmifyToken, active: utmifyActive },
        ],
      })
      toast({ title: 'Dados de tracking guardados' })
    } catch (e) {
      toast({ title: 'Erro ao guardar', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    }
  }

  async function testPixel() {
    await apiSend('/api/integrations', 'POST', { provider: 'META_PIXEL' })
    toast({ title: 'Teste enviado', description: 'O teste envia um evento tecnico e nao altera pagamentos nem assinaturas.' })
  }

  const withUtm = orders.filter((o) => o.utmSource || o.utmMedium || o.utmCampaign)

  const sellerTracking = adminView
    ? ['META_PIXEL', 'UTMIFY'].map((provider) => ({
        provider,
        rows: integrations.filter((i) => i.provider === provider),
      }))
    : []

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold font-manrope text-white">Tracking</h2>
        <p className="text-sm text-zinc-500">Acompanha eventos e conversoes das tuas campanhas. Atribui vendas as campanhas, anuncios e origens de trafego atraves dos parametros UTM.</p>
      </div>

      {adminView ? (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 space-y-4">
          <h3 className="font-semibold font-manrope text-white flex items-center gap-2">
            <Radar className="w-4 h-4 text-[#ef233c]" /> Estado de pixels e trackers por vendedor
          </h3>
          {sellerTracking.every((g) => g.rows.length === 0) ? (
            <p className="text-sm text-zinc-500">Nenhum vendedor configurou pixels ou trackers ainda.</p>
          ) : (
            sellerTracking.map((group) =>
              group.rows.length === 0 ? null : (
                <div key={group.provider} className="space-y-2">
                  <p className="text-xs uppercase tracking-widest text-zinc-500 font-manrope">
                    {group.provider === 'META_PIXEL' ? 'Meta Pixel' : 'UTMify'}
                  </p>
                  {group.rows.map((i) => (
                    <div key={i.id} className="flex flex-wrap items-center gap-2 text-xs border border-white/5 rounded-lg p-3">
                      <span className="text-zinc-200 font-medium">{i.userName ?? i.userEmail ?? 'vendedor'}</span>
                      {group.provider === 'META_PIXEL' && i.pixelId ? (
                        <Badge variant="outline" className="border-white/15 text-zinc-400 text-[10px]">Pixel {i.pixelId}</Badge>
                      ) : null}
                      {group.provider === 'UTMIFY' ? (
                        <Badge variant="outline" className={i.active ? 'border-[#ef233c]/40 text-red-200 text-[10px]' : 'border-white/15 text-zinc-500 text-[10px]'}>
                          {i.active ? 'activo' : 'inactivo'}
                        </Badge>
                      ) : null}
                      <span className="text-zinc-600 ml-auto">tokens nunca expostos ao admin</span>
                    </div>
                  ))}
                </div>
              ),
            )
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 space-y-4">
              <h3 className="font-semibold font-manrope text-white flex items-center gap-2">
                <Radar className="w-4 h-4 text-[#ef233c]" /> Meta Pixel
              </h3>
              <div className="space-y-1.5">
                <Label>Pixel ID</Label>
                <Input className="bg-white/5 border-white/10" value={pixelId} onChange={(e) => setPixelId(e.target.value)} placeholder="Ex.: 1234567890" />
              </div>
              <p className="text-xs text-zinc-600">Configura o teu Pixel e acompanha as conversoes das tuas campanhas publicitarias. O pixel e injectado automaticamente nos teus checkouts.</p>
              <Button variant="outline" size="sm" className="border-white/10 bg-white/5 text-zinc-300" onClick={testPixel}>
                Enviar evento de teste
              </Button>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 space-y-4">
              <h3 className="font-semibold font-manrope text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#ef233c]" /> UTMify
              </h3>
              <div className="space-y-1.5">
                <Label>Token de API</Label>
                <Input type="password" className="bg-white/5 border-white/10" value={utmifyToken} onChange={(e) => setUtmifyToken(e.target.value)} placeholder="Token da conta UTMify" />
              </div>
              <div className="flex items-center justify-between">
                <Label>Integracao activa</Label>
                <Switch checked={utmifyActive} onCheckedChange={setUtmifyActive} />
              </div>
            </div>
          </div>

          <Button className="bg-[#ef233c] hover:bg-red-700 text-white" onClick={saveTracking}>
            Guardar dados de tracking
          </Button>
        </>
      )}

      <div className="rounded-xl border border-white/10 bg-white/[0.02]">
        <div className="p-4 border-b border-white/5">
          <h3 className="font-semibold font-manrope text-white">Atribuicao UTM das encomendas (30 dias)</h3>
          <p className="text-xs text-zinc-500 mt-1">{withUtm.length} de {orders.length} encomendas com origem identificada.</p>
        </div>
        <div className="max-h-72 overflow-y-auto thin-scroll">
          {orders.length === 0 ? (
            <p className="text-sm text-zinc-500 p-6">Sem encomendas no periodo.</p>
          ) : (
            orders.slice(0, 50).map((o) => (
              <div key={o.id} className="flex items-center gap-3 p-3 border-b border-white/5 last:border-0 text-xs">
                <span className="text-zinc-600 font-mono w-12">#{o.number}</span>
                <span className="text-zinc-300 truncate flex-1">
                  {o.productTitle}
                  {adminView && o.sellerName ? <span className="text-zinc-600"> — {o.sellerName}</span> : null}
                </span>
                {o.utmSource ? (
                  <div className="flex gap-1.5 flex-wrap justify-end">
                    <Badge variant="outline" className="border-white/15 text-zinc-400 text-[10px]">{o.utmSource}</Badge>
                    {o.utmMedium && <Badge variant="outline" className="border-white/15 text-zinc-400 text-[10px]">{o.utmMedium}</Badge>}
                    {o.utmCampaign && <Badge variant="outline" className="border-[#ef233c]/40 text-red-200 text-[10px]">{o.utmCampaign}</Badge>}
                  </div>
                ) : (
                  <span className="text-zinc-700">directo</span>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}

/* ================= Integracoes ================= */

type ProducerWebhook = {
  id: string
  url: string
  secret: string | null
  events: string[]
  active: boolean
  createdAt: string
  lastDeliveries: Array<{ id: string; event: string; status: string; statusCode: number | null; error: string | null; createdAt: string }>
}

// Payment routing is platform-managed: entities are fixed and the payment
// reference is defined manually by the producer on each product (wizard).
function IntegrationsSection() {
  const { toast } = useToast()
  const [loading, setLoading] = useState(true)
  const [paypayActive, setPaypayActive] = useState(true)
  const [ekwanzaActive, setEkwanzaActive] = useState(true)
  const [pixelId, setPixelId] = useState('')
  const [utmifyToken, setUtmifyToken] = useState('')
  const [utmifyActive, setUtmifyActive] = useState(true)
  const [webhooks, setWebhooks] = useState<ProducerWebhook[]>([])
  const [hookUrl, setHookUrl] = useState('')
  const [hookSecret, setHookSecret] = useState('')
  const [hookEvents, setHookEvents] = useState<string[]>(['order.created', 'order.approved'])
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const [intg, hooks] = await Promise.all([
        apiGet<{ integrations: Integration[] }>('/api/integrations'),
        apiGet<{ webhooks: ProducerWebhook[] }>('/api/webhooks/mine').catch(() => ({ webhooks: [] as ProducerWebhook[] })),
      ])
      setPaypayActive(intg.integrations.find((i) => i.provider === 'PAYPAY')?.active ?? true)
      setEkwanzaActive(intg.integrations.find((i) => i.provider === 'EKWANZA')?.active ?? true)
      setPixelId(intg.integrations.find((i) => i.provider === 'META_PIXEL')?.pixelId ?? '')
      const uf = intg.integrations.find((i) => i.provider === 'UTMIFY')
      setUtmifyToken(uf?.accessToken ?? '')
      setUtmifyActive(uf?.active ?? true)
      setWebhooks(hooks.webhooks)
    } catch {
      toast({ title: 'Nao foi possivel carregar as integracoes', description: 'Tenta recarregar a pagina.', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])

  async function toggleMethod(provider: 'PAYPAY' | 'EKWANZA', active: boolean) {
    // Optimista: o toggle responde de imediato; revierte se o servidor falhar.
    if (provider === 'PAYPAY') setPaypayActive(active)
    else setEkwanzaActive(active)
    try {
      await apiSend('/api/integrations', 'PUT', { integrations: [{ provider, active }] })
      toast({
        title: active ? 'Metodo activado' : 'Metodo desactivado',
        description: active
          ? 'O checkout volta a aceitar encomendas por este metodo.'
          : 'Novas encomendas passam a usar o outro metodo activo (se existir).',
      })
    } catch (e) {
      if (provider === 'PAYPAY') setPaypayActive(!active)
      else setEkwanzaActive(!active)
      toast({ title: 'Erro ao guardar', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    }
  }

  async function saveTracking() {
    setBusy(true)
    try {
      await apiSend('/api/integrations', 'PUT', {
        integrations: [
          { provider: 'META_PIXEL', pixelId, active: Boolean(pixelId.trim()) },
          { provider: 'UTMIFY', accessToken: utmifyToken, active: utmifyActive },
        ],
      })
      toast({ title: 'Integracoes de rastreamento guardadas', description: 'Os eventos disparam quando o pagamento e confirmado.' })
    } catch (e) {
      toast({ title: 'Erro ao guardar', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  async function addWebhook() {
    setBusy(true)
    try {
      await apiSend('/api/webhooks/mine', 'POST', { url: hookUrl, secret: hookSecret || undefined, events: hookEvents })
      setHookUrl('')
      setHookSecret('')
      toast({ title: 'Webhook adicionado', description: 'Vais receber os eventos seleccionados neste endpoint.' })
      await load()
    } catch (e) {
      toast({ title: 'Erro ao adicionar', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  async function testWebhook(id: string) {
    try {
      const res = await apiSend<{ ok: boolean; statusCode?: number | null; error?: string | null }>('/api/webhooks/mine', 'POST', { action: 'test', id })
      toast({
        title: res.ok ? 'Evento de teste entregue' : 'Evento de teste falhou',
        description: res.ok ? `HTTP ${res.statusCode ?? 200} — verifica o teu endpoint.` : res.error ?? 'Verifica se o URL responde com HTTPS.',
        variant: res.ok ? 'default' : 'destructive',
      })
      await load()
    } catch (e) {
      toast({ title: 'Erro no teste', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    }
  }

  async function deleteWebhook(id: string) {
    try {
      await apiSend(`/api/webhooks/mine?id=${encodeURIComponent(id)}`, 'DELETE')
      toast({ title: 'Webhook removido' })
      await load()
    } catch (e) {
      toast({ title: 'Erro ao remover', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    }
  }

  async function toggleWebhook(id: string, active: boolean) {
    setWebhooks((prev) => prev.map((w) => (w.id === id ? { ...w, active } : w)))
    try {
      await apiSend('/api/webhooks/mine', 'PATCH', { id, active })
    } catch (e) {
      setWebhooks((prev) => prev.map((w) => (w.id === id ? { ...w, active: !active } : w)))
      toast({ title: 'Erro ao guardar', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    }
  }

  if (loading) {
    return (
      <div className="py-24 grid place-items-center">
        <Loader2 className="size-6 animate-spin text-zinc-500" />
      </div>
    )
  }

  const EVENT_LABELS: Array<{ id: string; label: string; hint: string }> = [
    { id: 'order.created', label: 'order.created', hint: 'compra registada no checkout (aguarda comprovativo)' },
    { id: 'order.approved', label: 'order.approved', hint: 'pagamento confirmado (manual ou pelo agente)' },
  ]

  return (
    <div className="space-y-8 max-w-3xl">
      <div>
        <h2 className="text-2xl font-bold font-manrope text-white">Integrações</h2>
        <p className="text-sm text-zinc-500">Métodos de pagamento, rastreamento de conversões e webhooks — tudo num só sítio.</p>
      </div>

      {/* ===== Metodos de pagamento ===== */}
      <section className="space-y-4">
        <div>
          <h3 className="font-semibold font-manrope text-white">Métodos de pagamento</h3>
          <p className="text-sm text-zinc-500 mt-0.5">Activa ou desactiva os métodos aceites nos teus checkouts. Desactivar um método redirecciona o comprador para o outro activo; sem métodos activos, o checkout bloqueia.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* PayPay */}
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center rounded-lg bg-white px-3 py-1.5">
                <img src="/logos/paypay.webp" alt="PayPay Africa" className="h-6 w-auto" />
              </span>
              <Switch checked={paypayActive} onCheckedChange={(v) => void toggleMethod('PAYPAY', v)} aria-label="Activar PayPay" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-xs text-zinc-500 uppercase tracking-widest">Entidade</p>
                <p className="font-mono text-lg font-bold text-white">10116</p>
              </div>
              <div>
                <p className="text-xs text-zinc-500 uppercase tracking-widest">Referência</p>
                <p className="text-zinc-300">Por produto</p>
              </div>
            </div>
            <p className={`text-xs ${paypayActive ? 'text-emerald-400' : 'text-zinc-500'}`}>
              {paypayActive ? 'Activo — o checkout aceita encomendas PayPay.' : 'Desactivado — novas encomendas usam E-Kwanza (se activo).'}
            </p>
          </div>

          {/* E-Kwanza */}
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center rounded-lg bg-white px-3 py-1.5">
                <img src="/logos/ekwanza.webp" alt="E-Kwanza" className="h-6 w-auto" />
              </span>
              <Switch checked={ekwanzaActive} onCheckedChange={(v) => void toggleMethod('EKWANZA', v)} aria-label="Activar E-Kwanza" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-xs text-zinc-500 uppercase tracking-widest">Entidade</p>
                <p className="font-mono text-lg font-bold text-white">525</p>
              </div>
              <div>
                <p className="text-xs text-zinc-500 uppercase tracking-widest">Referência</p>
                <p className="text-zinc-300">Por produto</p>
              </div>
            </div>
            <p className={`text-xs ${ekwanzaActive ? 'text-emerald-400' : 'text-zinc-500'}`}>
              {ekwanzaActive ? 'Activo — o checkout aceita encomendas E-Kwanza.' : 'Desactivado — novas encomendas usam PayPay (se activo).'}
            </p>
          </div>
        </div>
        {!paypayActive && !ekwanzaActive && (
          <div className="rounded-xl border border-[#ef233c]/40 bg-[#ef233c]/[0.08] p-4 text-sm text-red-200">
            Ambos os métodos estão desactivados: nenhum comprador consegue concluir o checkout até activares pelo menos um.
          </div>
        )}
      </section>

      {/* ===== Rastreamento de conversoes ===== */}
      <section className="space-y-4">
        <div>
          <h3 className="font-semibold font-manrope text-white">Rastreamento de conversões</h3>
          <p className="text-sm text-zinc-500 mt-0.5">Pixel e eventos de compra enviados quando o pagamento é confirmado.</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5 space-y-5">
          {/* Meta Pixel */}
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center rounded-lg bg-white/[0.06] px-3 py-1.5">
                <img src="/logos/meta-pixel.png" alt="Meta Pixel" className="h-6 w-auto" />
              </span>
              <div>
                <p className="font-medium text-white text-sm">Meta Pixel + Conversions API</p>
                <p className="text-xs text-zinc-500">Eventos PageView e InitiateCheckout no checkout; Purchase via CAPI na aprovação.</p>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="intg-pixel">ID do Pixel</Label>
              <Input id="intg-pixel" className="bg-white/5 border-white/10" placeholder="Ex.: 1234567890123456" value={pixelId} onChange={(e) => setPixelId(e.target.value)} />
            </div>
          </div>

          {/* UTMify */}
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center rounded-lg bg-white px-3 py-1.5">
                <img src="/logos/utmify.webp" alt="Utmify" className="h-6 w-auto" />
              </span>
              <div className="flex-1">
                <p className="font-medium text-white text-sm">UTMify</p>
                <p className="text-xs text-zinc-500">Atribui cada venda aprovada à campanha UTM correcta.</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-zinc-400">Activo</span>
                <Switch checked={utmifyActive} onCheckedChange={setUtmifyActive} aria-label="Activar UTMify" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="intg-utmify">Token de API</Label>
              <Input id="intg-utmify" type="password" className="bg-white/5 border-white/10" placeholder="Token da aplicacao UTMify" value={utmifyToken} onChange={(e) => setUtmifyToken(e.target.value)} />
            </div>
          </div>

          <Button className="bg-[#ef233c] hover:bg-red-700 text-white" disabled={busy} onClick={() => void saveTracking()}>
            Guardar rastreamento
          </Button>
        </div>
      </section>

      {/* ===== Webhooks ===== */}
      <section className="space-y-4">
        <div>
          <h3 className="font-semibold font-manrope text-white">Webhooks</h3>
          <p className="text-sm text-zinc-500 mt-0.5">Recebe os eventos das tuas vendas no teu sistema. Entregas assinadas com HMAC-SHA256 no cabeçalho <span className="font-mono text-zinc-300">X-Rivo-Signature</span> quando definires um secret.</p>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5 space-y-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center rounded-lg overflow-hidden">
              <img src="/logos/webhook.png" alt="Webhook" className="h-9 w-9 object-cover" />
            </span>
            <p className="text-sm text-zinc-300">Endpoint HTTPS que recebe um POST JSON por evento. Máximo de 5 por produtor.</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="hook-url">URL do endpoint (HTTPS)</Label>
              <Input id="hook-url" className="bg-white/5 border-white/10" placeholder="https://teu-sistema.com/rivo" value={hookUrl} onChange={(e) => setHookUrl(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hook-secret">Secret HMAC (opcional)</Label>
              <Input id="hook-secret" className="bg-white/5 border-white/10" placeholder="Frase secreta para assinar" value={hookSecret} onChange={(e) => setHookSecret(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {EVENT_LABELS.map((ev) => {
              const on = hookEvents.includes(ev.id)
              return (
                <label
                  key={ev.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                    on ? 'border-[#ef233c]/50 bg-[#ef233c]/[0.08]' : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={on}
                    onChange={() => setHookEvents((prev) => (on ? prev.filter((x) => x !== ev.id) : [...prev, ev.id]))}
                  />
                  <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded border ${on ? 'border-[#ef233c] bg-[#ef233c] text-white' : 'border-white/20'}`}>
                    {on && <Check className="size-3" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-mono text-xs text-white">{ev.label}</span>
                    <span className="block text-[11px] text-zinc-500">{ev.hint}</span>
                  </span>
                </label>
              )
            })}
          </div>

          <Button className="bg-[#ef233c] hover:bg-red-700 text-white" disabled={busy || hookEvents.length === 0} onClick={() => void addWebhook()}>
            <Plus className="w-4 h-4 mr-1" /> Adicionar webhook
          </Button>
        </div>

        {webhooks.length > 0 && (
          <div className="space-y-3">
            {webhooks.map((w) => (
              <div key={w.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-sm text-white" title={w.url}>{w.url}</p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      {w.events.map((ev) => (
                        <span key={ev} className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-zinc-300">{ev}</span>
                      ))}
                      {w.secret && <span className="text-[10px] text-zinc-500">assinado com secret</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" className="border-white/10 text-zinc-300 hover:bg-white/5" onClick={() => void testWebhook(w.id)}>
                      <Zap className="w-3.5 h-3.5 mr-1" /> Testar
                    </Button>
                    <Button variant="outline" size="sm" className="border-red-500/30 text-red-300 hover:bg-red-500/10" onClick={() => void deleteWebhook(w.id)}>
                      <Trash2 className="w-3.5 h-3.5 mr-1" /> Remover
                    </Button>
                    <Switch checked={w.active} onCheckedChange={(v) => void toggleWebhook(w.id, v)} aria-label="Activar webhook" />
                  </div>
                </div>
                {w.lastDeliveries.length > 0 && (
                  <div className="border-t border-white/5 pt-2 space-y-1">
                    {w.lastDeliveries.slice(0, 3).map((d) => (
                      <div key={d.id} className="flex items-center gap-2 text-[11px] text-zinc-500">
                        <span className={`size-1.5 rounded-full ${d.status === 'SUCCESS' ? 'bg-emerald-400' : 'bg-red-400'}`} />
                        <span className="font-mono text-zinc-400">{d.event}</span>
                        <span>{d.status === 'SUCCESS' ? `entregue (HTTP ${d.statusCode ?? 200})` : `falhou${d.statusCode ? ` (HTTP ${d.statusCode})` : ''}${d.error ? `: ${d.error.slice(0, 60)}` : ''}`}</span>
                        <span className="ml-auto">{fmtDateTime(d.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ===== Como funciona ===== */}
      <div className="rounded-xl border border-[#ef233c]/30 bg-[#ef233c]/[0.05] p-5 space-y-2">
        <h3 className="font-semibold font-manrope text-white text-sm">Como funciona</h3>
        <ul className="text-sm text-zinc-300 space-y-1.5 list-disc list-inside">
          <li>A entidade é fixa para toda a plataforma: PayPay 10116 e E-Kwanza 525.</li>
          <li>A referência de pagamento é adicionada por ti, ao criar ou editar cada produto; sem referência, a RIVO gera uma automática por encomenda.</li>
          <li>O evento <span className="font-mono">order.created</span> dispara logo no checkout (notificação de compra); <span className="font-mono">order.approved</span>, Meta Purchase e UTMify disparam quando o pagamento é confirmado.</li>
          <li>O nome do titular não é mostrado ao comprador em lado nenhum do checkout.</li>
        </ul>
      </div>
    </div>
  )
}

/* ================= Assinatura ================= */

function SubscriptionSection() {
  const { toast } = useToast()
  const [sub, setSub] = useState<Subscription | null>(null)
  const [payments, setPayments] = useState<SubscriptionPayment[]>([])
  const [pendingPayment, setPendingPayment] = useState<SubscriptionPayment | null>(null)
  const [busy, setBusy] = useState(false)

  async function load() {
    const data = await apiGet<{ subscription: Subscription | null; payments: SubscriptionPayment[] }>('/api/subscription')
    setSub(data.subscription)
    setPayments(data.payments)
    const pending = data.payments.find((p) => p.status === 'PENDING' && !p.proofUrl)
    setPendingPayment(pending ?? null)
  }

  useEffect(() => {
    void load()
  }, [])

  async function choosePlan(planId: string) {
    setBusy(true)
    try {
      const res = await apiSend<{ payment: SubscriptionPayment }>('/api/subscription', 'POST', { plan: planId, provider: 'PAYPAY' })
      setPendingPayment(res.payment)
      toast({ title: 'Referencia gerada', description: 'Paga a mensalidade e envia o comprovativo para activacao.' })
      await load()
    } catch (e) {
      toast({ title: 'Erro', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  async function uploadProof(file: File) {
    if (!pendingPayment) return
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: 'O comprovativo nao pode exceder 10 MB', variant: 'destructive' })
      return
    }
    setBusy(true)
    try {
      const dataUrl = await fileToDataUrl(file)
      await apiSend('/api/subscription/proof', 'POST', { paymentId: pendingPayment.id, proofName: file.name, proofUrl: dataUrl })
      toast({ title: 'Comprovativo enviado com sucesso.', description: 'A equipa RIVO vai confirmar e activar a tua assinatura por 30 dias.' })
      setPendingPayment(null)
      await load()
    } catch (e) {
      toast({ title: 'Erro', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const daysLeft = sub ? Math.max(0, Math.ceil((new Date(sub.expiresAt).getTime() - Date.now()) / 86400000)) : 0

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold font-manrope text-white">Assinatura</h2>
        <p className="text-sm text-zinc-500">Gestao da conta e da assinatura. Sem comissao RIVO sobre as vendas — apenas mensalidade.</p>
      </div>

      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Gem className="w-8 h-8 text-[#ef233c]" />
          <div>
            <div className="flex items-center gap-3">
              <p className="font-semibold text-white font-manrope">{sub ? planLabel(sub.plan) : 'Sem plano'}</p>
              <SubscriptionBadge subscription={sub} />
            </div>
            <p className="text-sm text-zinc-500 mt-1">
              {sub ? `Valida ate ${fmtDate(sub.expiresAt)} (${daysLeft} dia${daysLeft === 1 ? '' : 's'})` : 'Cria a tua assinatura para vender.'}
            </p>
          </div>
        </div>
      </div>

      {pendingPayment && (
        <div className="rounded-xl border border-[#ef233c]/50 bg-[#ef233c]/[0.08] p-6 space-y-3">
          <h3 className="font-semibold font-manrope text-white">Pagamento da assinatura RIVO</h3>
          <div className="flex flex-wrap gap-6 text-sm text-zinc-300">
            <div>
              <p className="text-xs text-zinc-500 uppercase tracking-widest">Entidade</p>
              <p className="text-xl font-bold font-manrope text-white">{pendingPayment.entity}</p>
            </div>
            <div>
              <p className="text-xs text-zinc-500 uppercase tracking-widest">Referencia</p>
              <p className="text-xl font-bold font-manrope text-[#ef233c]">{pendingPayment.reference}</p>
            </div>
            <div>
              <p className="text-xs text-zinc-500 uppercase tracking-widest">Valor</p>
              <p className="text-xl font-bold font-manrope text-white">{kz(pendingPayment.amountKz)}</p>
            </div>
          </div>
          <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-white/20 p-4 cursor-pointer hover:border-[#ef233c] transition-colors text-sm text-zinc-400">
            <UploadCloudIcon /> Carregar comprovativo de assinatura (ate 10 MB)
            <input
              type="file"
              accept="image/*,application/pdf"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void uploadProof(f)
              }}
            />
          </label>
          <p className="text-xs text-zinc-500">Pagamento de assinatura RIVO. A activacao acontece apos aprovacao do comprovativo pela equipa.</p>
        </div>
      )}

      <div>
        <h3 className="font-semibold font-manrope text-white mb-4">Planos em Kwanzas</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`relative p-6 rounded-xl flex flex-col border ${
                plan.highlight ? 'border-[#ef233c] bg-zinc-900/40 shadow-[0_0_30px_rgba(239,35,60,0.1)]' : 'border-zinc-800 bg-black'
              }`}
            >
              {plan.highlight && (
                <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-[#ef233c] text-white text-[10px] font-bold uppercase tracking-widest px-3 py-0.5 rounded-full font-manrope">
                  Recomendado
                </div>
              )}
              <h4 className="font-bold font-manrope text-white">{plan.name}</h4>
              <p className="text-xs text-zinc-500 mb-3 mt-1">{plan.tagline}</p>
              <p className="text-3xl font-bold font-manrope text-white mb-1">
                {new Intl.NumberFormat('pt-PT').format(plan.priceKz)} <span className="text-sm text-zinc-500">Kz/mes</span>
              </p>
              <ul className="text-xs text-zinc-400 space-y-1.5 my-4 flex-1">
                {plan.features.map((f) => (
                  <li key={f} className="flex gap-2"><Check className="w-3 h-3 text-[#ef233c] shrink-0 mt-0.5" /> {f}</li>
                ))}
              </ul>
              <Button
                className={plan.highlight ? 'bg-[#ef233c] hover:bg-red-700 text-white' : 'bg-white/5 border border-white/10 text-white hover:bg-white/10'}
                disabled={busy}
                onClick={() => void choosePlan(plan.id)}
              >
                {sub?.plan === plan.id ? 'Renovar 30 dias' : 'Escolher plano'}
              </Button>
            </div>
          ))}
        </div>
      </div>

      {payments.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] max-h-72 overflow-y-auto thin-scroll">
          <div className="p-4 border-b border-white/5">
            <h3 className="font-semibold font-manrope text-white">Historico de pagamentos de assinatura</h3>
          </div>
          {payments.map((p) => (
            <div key={p.id} className="flex items-center gap-3 p-3 border-b border-white/5 last:border-0 text-sm">
              <span className="text-zinc-300 flex-1">{planLabel(p.plan)} &middot; {kz(p.amountKz)}</span>
              <span className="text-xs text-zinc-600">Ref. {p.reference}</span>
              <span className="text-xs text-zinc-600 hidden sm:block">{fmtDate(p.createdAt)}</span>
              <StatusBadge status={p.status} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function UploadCloudIcon() {
  return <svg className="w-4 h-4 text-[#ef233c]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" /><path d="M12 12v9" /><path d="m16 16-4-4-4 4" /></svg>
}
