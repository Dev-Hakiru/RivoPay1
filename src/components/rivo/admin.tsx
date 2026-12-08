'use client'

import { useCallback, useEffect, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts'
import {
  Bell,
  Check,
  FileSearch,
  FileText,
  Gem,
  History,
  Layers,
  LogOut,
  Loader2,
  Minus,
  Package,
  Plug,
  Plus,
  Radar,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Trash2,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react'
import {
  AppFooter,
  Logo,
  NotificationsPanel,
  ProfilePanel,
  TopBarUserMenu,
} from '@/components/rivo/chrome'
import {
  apiGet,
  apiSend,
  downloadCsv,
  type AdminOverview,
  type BalanceEventRow,
  type OrderFull,
  type OrderRow,
  type SessionUser,
  type WebhookDeliveryRow,
} from '@/components/rivo/api'
import { AiAnalysisPanel, AiVerdictBadge } from '@/components/rivo/ai-panel'
import { BumpsSection, CustomersSection, ProofsSection, ProductsSection, TrackingSection } from '@/components/rivo/producer'
import { PLANS, fmtDate, fmtDateTime, kz, planLabel, providerLabel, statusLabel } from '@/lib/rivo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'

type AdminSection = 'sellers' | 'products' | 'orders' | 'proofs' | 'customers' | 'bumps' | 'tracking' | 'subscriptions' | 'reports' | 'webhooks' | 'audit' | 'notifications' | 'profile'

type NavGroup = { title: string; items: Array<{ id: AdminSection; label: string; icon: React.ComponentType<{ className?: string }> }> }

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Operacao',
    items: [
      { id: 'reports', label: 'Dashboard', icon: FileSearch },
      { id: 'orders', label: 'Encomendas', icon: ShoppingCart },
      { id: 'proofs', label: 'Comprovativos', icon: FileText },
      { id: 'products', label: 'Produtos', icon: Package },
      { id: 'customers', label: 'Clientes', icon: Users },
      { id: 'bumps', label: 'Order Bumps', icon: Layers },
      { id: 'tracking', label: 'Tracking', icon: Radar },
    ],
  },
  {
    title: 'Vendedores',
    items: [
      { id: 'sellers', label: 'Vendedores', icon: Users },
      { id: 'subscriptions', label: 'Assinaturas', icon: Gem },
    ],
  },
  {
    title: 'Sistema',
    items: [
      { id: 'webhooks', label: 'Webhooks', icon: Plug },
      { id: 'audit', label: 'Auditoria', icon: ScrollText },
      { id: 'notifications', label: 'Notificacoes', icon: Bell },
      { id: 'profile', label: 'Perfil', icon: ShieldCheck },
    ],
  },
]

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    APPROVED: 'bg-[#ef233c]/15 text-red-200 border-[#ef233c]/40',
    ACTIVE: 'bg-[#ef233c]/15 text-red-200 border-[#ef233c]/40',
    PROOF_SENT: 'bg-yellow-500/10 text-yellow-200 border-yellow-500/40',
    PENDING: 'bg-white/10 text-zinc-300 border-white/20',
    TRIALING: 'bg-white/10 text-zinc-300 border-white/20',
    REJECTED: 'bg-red-950/50 text-red-300 border-red-900',
    EXPIRED: 'bg-red-950/50 text-red-300 border-red-900',
    SUSPENDED: 'bg-red-950/50 text-red-300 border-red-900',
  }
  return (
    <span className={`inline-flex px-2.5 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap ${map[status] ?? 'bg-white/10 text-zinc-300 border-white/20'}`}>
      {statusLabel(status)}
    </span>
  )
}

export function AdminApp({ user, onLogout, initialSection }: { user: SessionUser; onLogout: () => void; initialSection?: AdminSection }) {
  const [section, setSection] = useState<AdminSection>(initialSection ?? 'reports')
  const [sidebarOpen, setSidebarOpen] = useState(false)

  return (
    <div className="min-h-screen flex flex-col relative z-10">
      <header className="sticky top-0 z-40 bg-black/70 backdrop-blur-xl border-b border-white/5">
        <div className="flex items-center justify-between px-4 sm:px-6 py-3">
          <div className="flex items-center gap-3">
            <button className="lg:hidden p-2 text-zinc-400 hover:text-white" onClick={() => setSidebarOpen(!sidebarOpen)} aria-label="Menu">
              <Zap className="w-5 h-5" />
            </button>
            <Logo size="sm" />
            <span className="hidden sm:inline text-[10px] uppercase tracking-widest text-zinc-600 ml-2">Consola administrativa</span>
          </div>
          <TopBarUserMenu user={user} onLogout={onLogout} />
        </div>
      </header>

      <div className="flex flex-1">
        <aside
          className={`${
            sidebarOpen ? 'block' : 'hidden'
          } lg:block fixed lg:sticky top-[57px] left-0 w-64 h-[calc(100vh-57px)] lg:h-auto lg:max-h-[calc(100vh-57px)] lg:overflow-y-auto thin-scroll z-30 bg-[#050505] border-r border-white/5 p-4 self-start`}
        >
          <nav className="space-y-1">
            {NAV_GROUPS.map((group, gi) => (
              <div key={group.title} className={gi > 0 ? 'pt-4 mt-1 border-t border-white/5' : ''}>
                <p className="px-3 pb-1.5 text-[10px] uppercase tracking-widest text-zinc-600 font-manrope">{group.title}</p>
                {group.items.map((item) => (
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
                  </button>
                ))}
              </div>
            ))}
          </nav>
        </aside>

        <main className="flex-1 min-w-0 px-4 sm:px-6 py-6">
          {section === 'sellers' && <SellersSection />}
          {section === 'products' && <AdminProductsSection />}
          {section === 'subscriptions' && <SubscriptionsSection />}
          {section === 'orders' && <AdminOrdersSection />}
          {section === 'proofs' && <ProofsSection adminView />}
          {section === 'customers' && <CustomersSection adminView />}
          {section === 'bumps' && <BumpsSection adminView />}
          {section === 'tracking' && <TrackingSection adminView />}
          {section === 'reports' && <ReportsSection />}
          {section === 'webhooks' && <WebhooksSection />}
          {section === 'audit' && <AuditSection />}
          {section === 'notifications' && <NotificationsPanel />}
          {section === 'profile' && <ProfilePanel user={user} onUpdated={() => {}} />}
        </main>
      </div>
      <AppFooter />
    </div>
  )
}

function useOverview(refreshKey = 0) {
  const [data, setData] = useState<AdminOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const load = useCallback(() => {
    setLoading(true)
    apiGet<AdminOverview>('/api/admin/overview')
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])
  useEffect(() => {
    let alive = true
    apiGet<AdminOverview>('/api/admin/overview')
      .then((d) => {
        if (alive) setData(d)
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [refreshKey])
  return { data, loading, load }
}

const PLAN_DURATIONS: Array<{ value: number; label: string }> = [
  { value: 7, label: '7 dias' },
  { value: 30, label: '30 dias' },
  { value: 90, label: '90 dias' },
  { value: 365, label: '365 dias' },
  { value: 36500, label: 'Ilimitado' },
]

function PlanDialog({ seller, onClose }: { seller: AdminOverview['sellers'][number]; onClose: () => void }) {
  const { toast } = useToast()
  const [plan, setPlan] = useState(seller.subscription?.plan ?? 'TRIAL')
  const [days, setDays] = useState(30)
  const [saving, setSaving] = useState(false)

  async function apply() {
    setSaving(true)
    try {
      await apiSend('/api/admin/overview', 'POST', { action: 'setPlan', userId: seller.id, plan, days })
      toast({
        title: 'Plano actualizado',
        description: `${seller.name} ficou com ${planLabel(plan)} ${days >= 36500 ? 'ilimitado' : `por ${days} dias`}.`,
      })
      onClose()
    } catch (e) {
      toast({ title: 'Erro', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-black border-white/10 text-white max-w-md">
        <DialogHeader>
          <DialogTitle className="font-manrope">Mudar plano &mdash; {seller.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Plano</Label>
            <Select value={plan} onValueChange={setPlan}>
              <SelectTrigger className="bg-white/5 border-white/10 text-white"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-black border-white/10 text-white">
                <SelectItem value="TRIAL">Trial (gratis)</SelectItem>
                <SelectItem value="STARTER">Starter</SelectItem>
                <SelectItem value="PRO">Pro</SelectItem>
                <SelectItem value="BUSINESS">Business</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Validade</Label>
            <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
              <SelectTrigger className="bg-white/5 border-white/10 text-white"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-black border-white/10 text-white">
                {PLAN_DURATIONS.map((d) => (
                  <SelectItem key={d.value} value={String(d.value)}>{d.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p className="text-xs text-zinc-500">
            {plan === 'TRIAL'
              ? 'O Trial volta ao estado TRIALING e o produtor nao consegue publicar mais de 10 produtos.'
              : 'O produtor recebe uma notificacao e a assinatura fica activa imediatamente.'}
          </p>
          <Button className="w-full bg-[#ef233c] hover:bg-red-700 text-white" disabled={saving} onClick={() => void apply()}>
            {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Gem className="w-4 h-4 mr-2" />}
            Aplicar plano
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

const BALANCE_QUICK = [5000, 10000, 25000, 50000]

const BALANCE_KIND_LABEL: Record<string, string> = {
  SALE: 'Venda aprovada',
  SALE_REVERT: 'Reversao de venda',
  ADMIN_ADJUST: 'Ajuste do admin',
}

function BalanceDialog({
  seller,
  onClose,
  onChanged,
}: {
  seller: AdminOverview['sellers'][number]
  onClose: () => void
  onChanged: () => void
}) {
  const { toast } = useToast()
  const [mode, setMode] = useState<'add' | 'remove'>('add')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [events, setEvents] = useState<BalanceEventRow[] | null>(null)

  useEffect(() => {
    let alive = true
    apiGet<{ events: BalanceEventRow[] }>(`/api/admin/balance?userId=${seller.id}`)
      .then((d) => {
        if (alive) setEvents(d.events)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [seller.id])

  const value = Math.round(Number(amount.replace(/[^\d]/g, '')) || 0)
  const signed = mode === 'add' ? value : -value

  async function apply() {
    if (value <= 0) {
      toast({ title: 'Erro', description: 'Indica um valor em Kwanzas maior que zero.', variant: 'destructive' })
      return
    }
    setSaving(true)
    try {
      await apiSend('/api/admin/overview', 'POST', {
        action: 'addBalance',
        userId: seller.id,
        amountKz: signed,
        note: note.trim() || undefined,
      })
      toast({
        title: mode === 'add' ? 'Saldo adicionado' : 'Saldo removido',
        description: `${seller.name}: ${mode === 'add' ? '+' : '-'}${kz(value)}. O produtor recebeu uma notificacao.`,
      })
      onChanged()
      onClose()
    } catch (e) {
      toast({ title: 'Erro', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-black border-white/10 text-white max-w-md">
        <DialogHeader>
          <DialogTitle className="font-manrope">Saldo do produtor &mdash; {seller.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/5 px-3 py-2.5">
            <span className="text-sm text-zinc-400">Saldo actual</span>
            <span className="text-sm font-bold font-manrope text-white">{kz(seller.balanceKz)}</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant={mode === 'add' ? 'default' : 'outline'}
              className={mode === 'add' ? 'bg-[#ef233c] hover:bg-red-700 text-white' : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'}
              onClick={() => setMode('add')}
            >
              <Plus className="w-4 h-4 mr-1" /> Adicionar
            </Button>
            <Button
              type="button"
              variant={mode === 'remove' ? 'default' : 'outline'}
              className={mode === 'remove' ? 'bg-yellow-600 hover:bg-yellow-500 text-white' : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'}
              onClick={() => setMode('remove')}
            >
              <Minus className="w-4 h-4 mr-1" /> Remover
            </Button>
          </div>

          <div className="space-y-2">
            <Label>Valor (Kz)</Label>
            <Input
              inputMode="numeric"
              placeholder="Ex: 25000"
              className="bg-white/5 border-white/10 text-white"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))}
            />
            <div className="flex flex-wrap gap-1.5">
              {BALANCE_QUICK.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setAmount(String(q))}
                  className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-white/10 hover:text-white"
                >
                  +{new Intl.NumberFormat('pt-PT').format(q)}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Motivo (opcional)</Label>
            <Input
              placeholder="Ex: vendas da semana, correccao de saldo..."
              className="bg-white/5 border-white/10 text-white"
              value={note}
              maxLength={300}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <Button
            className="w-full bg-[#ef233c] hover:bg-red-700 text-white"
            disabled={saving || value <= 0}
            onClick={() => void apply()}
          >
            {saving ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : mode === 'add' ? (
              <Plus className="w-4 h-4 mr-2" />
            ) : (
              <Minus className="w-4 h-4 mr-2" />
            )}
            {mode === 'add' ? 'Adicionar' : 'Remover'} {value > 0 ? kz(value) : 'saldo'}
          </Button>

          <div className="space-y-2 border-t border-white/5 pt-3">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-zinc-500 font-manrope">
              <History className="w-3.5 h-3.5" /> Movimentos de saldo
            </p>
            <div className="max-h-44 overflow-y-auto thin-scroll space-y-1.5 pr-1">
              {events === null ? (
                <p className="text-xs text-zinc-600">A carregar movimentos...</p>
              ) : events.length === 0 ? (
                <p className="text-xs text-zinc-600">Ainda sem movimentos de saldo.</p>
              ) : (
                events.map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-white/[0.02] px-2.5 py-1.5">
                    <div className="min-w-0">
                      <p className="text-xs text-zinc-300 truncate">
                        {BALANCE_KIND_LABEL[ev.kind] ?? ev.kind}
                        {ev.orderNumber ? ` · encomenda #${ev.orderNumber}` : ''}
                        {ev.note ? ` · ${ev.note}` : ''}
                      </p>
                      <p className="text-[10px] text-zinc-600">
                        {fmtDateTime(ev.createdAt)}
                        {ev.byAdminName ? ` · por ${ev.byAdminName}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className={`text-xs font-semibold ${ev.amountKz >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        {ev.amountKz >= 0 ? '+' : '-'}{kz(Math.abs(ev.amountKz))}
                      </p>
                      <p className="text-[10px] text-zinc-600">saldo: {kz(ev.balanceAfterKz)}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function SellersSection() {
  const { toast } = useToast()
  const { data, loading, load } = useOverview()
  const [planTarget, setPlanTarget] = useState<AdminOverview['sellers'][number] | null>(null)
  const [balanceTarget, setBalanceTarget] = useState<AdminOverview['sellers'][number] | null>(null)

  async function activate(userId: string) {
    try {
      await apiSend('/api/admin/overview', 'POST', { action: 'activate', userId })
      toast({ title: 'Assinatura activada por 30 dias', description: 'Esta accao nao regista uma receita sem comprovativo aprovado.' })
      load()
    } catch (e) {
      toast({ title: 'Erro', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold font-manrope text-white">Vendedores</h2>
        <p className="text-sm text-zinc-500">
          {data?.stats.sellers ?? 0} produtores registados na plataforma · saldo total dos produtores: {kz(data?.stats.producersBalanceKz ?? 0)}
        </p>
      </div>

      {loading ? (
        <p className="text-sm text-zinc-500">A carregar vendedores...</p>
      ) : (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] max-h-[36rem] overflow-y-auto thin-scroll">
          {(data?.sellers ?? []).map((s) => (
            <div key={s.id} className="flex flex-col md:flex-row md:items-center gap-3 p-4 border-b border-white/5 last:border-0">
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white font-medium truncate">{s.name}</p>
                <p className="text-xs text-zinc-500 truncate">{s.email} &middot; desde {fmtDate(s.createdAt)}</p>
              </div>
              <div className="flex items-center gap-2 text-xs text-zinc-400 flex-wrap">
                <span className="flex items-center gap-1"><Package className="w-3 h-3" /> {s.productsCount} produtos</span>
                <span>{s.approvedOrders} vendas &middot; {kz(s.approvedKz)}</span>
                <span className="flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-zinc-300">
                  <Wallet className="w-3 h-3 text-[#ef233c]" /> Saldo: {kz(s.balanceKz)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {s.subscription && (
                  <span className="text-xs text-zinc-500">
                    {planLabel(s.subscription.plan)} &middot; {s.subscription.expiresAt && new Date(s.subscription.expiresAt).getTime() - Date.now() > 300 * 24 * 3600 * 1000 ? 'ilimitado' : `ate ${fmtDate(s.subscription.expiresAt)}`}
                  </span>
                )}
                <StatusBadge status={s.subscription?.status ?? 'EXPIRED'} />
                <Button
                  variant="outline"
                  size="sm"
                  className="border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10 text-xs"
                  onClick={() => setBalanceTarget(s)}
                >
                  <Wallet className="w-3 h-3 mr-1" /> Saldo
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="border-[#ef233c]/40 bg-[#ef233c]/10 text-red-200 hover:bg-[#ef233c]/20 text-xs"
                  onClick={() => setPlanTarget(s)}
                >
                  <Gem className="w-3 h-3 mr-1" /> Mudar plano
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10 text-xs"
                  onClick={() => void activate(s.id)}
                >
                  <RefreshCw className="w-3 h-3 mr-1" /> +30 dias
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {planTarget && (
        <PlanDialog
          seller={planTarget}
          onClose={() => {
            setPlanTarget(null)
            load()
          }}
        />
      )}

      {balanceTarget && (
        <BalanceDialog
          seller={balanceTarget}
          onClose={() => setBalanceTarget(null)}
          onChanged={load}
        />
      )}
    </div>
  )
}

function SubscriptionsSection() {
  const { toast } = useToast()
  const { data, loading, load } = useOverview()
  const [proofView, setProofView] = useState<string | null>(null)

  const pending = (data?.subPayments ?? []).filter((p) => p.status === 'PENDING')
  const reviewed = (data?.subPayments ?? []).filter((p) => p.status !== 'PENDING')

  async function act(action: 'approveSubPayment' | 'rejectSubPayment', paymentId: string) {
    try {
      await apiSend('/api/admin/overview', 'POST', { action, paymentId })
      toast({
        title: action === 'approveSubPayment' ? 'Pagamento aprovado e assinatura activada por 30 dias' : 'Pagamento recusado',
      })
      load()
    } catch (e) {
      toast({ title: 'Erro', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold font-manrope text-white">Assinaturas dos vendedores</h2>
        <p className="text-sm text-zinc-500">
          Comprovativos por aprovar: {pending.length} &middot; Assinaturas activas: {data?.stats.activeSubs ?? 0} &middot; Expiradas/suspensas: {data?.stats.expiredSubs ?? 0}
        </p>
      </div>

      <div className="rounded-xl border border-white/10 bg-white/[0.02]">
        <div className="p-4 border-b border-white/5">
          <h3 className="font-semibold font-manrope text-white">Comprovativos em revisao</h3>
        </div>
        {loading ? (
          <p className="text-sm text-zinc-500 p-6">A carregar...</p>
        ) : pending.length === 0 ? (
          <p className="text-sm text-zinc-500 p-6">Nenhum pagamento de assinatura pendente.</p>
        ) : (
          pending.map((p) => (
            <div key={p.id} className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 border-b border-white/5 last:border-0">
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white font-medium">
                  {p.userName} <span className="text-zinc-500">({p.userEmail})</span>
                </p>
                <p className="text-xs text-zinc-500">
                  {planLabel(p.plan)} &middot; {kz(p.amountKz)} &middot; {providerLabel(p.provider)} &middot; Ent. {p.entity} / Ref. {p.reference}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {p.proofUrl ? (
                  <Button variant="outline" size="sm" className="border-white/10 bg-white/5 text-zinc-300" onClick={() => setProofView(p.proofUrl)}>
                    Ver comprovativo
                  </Button>
                ) : (
                  <span className="text-xs text-zinc-600">Sem comprovativo</span>
                )}
                <Button size="sm" className="bg-[#ef233c] hover:bg-red-700 text-white" onClick={() => void act('approveSubPayment', p.id)}>
                  <Check className="w-3 h-3 mr-1" /> Aprovar
                </Button>
                <Button size="sm" variant="outline" className="border-white/15 bg-white/5 text-zinc-300" onClick={() => void act('rejectSubPayment', p.id)}>
                  <X className="w-3 h-3 mr-1" /> Recusar
                </Button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="rounded-xl border border-white/10 bg-white/[0.02]">
        <div className="p-4 border-b border-white/5">
          <h3 className="font-semibold font-manrope text-white">Pagamentos das assinaturas (historico)</h3>
        </div>
        <div className="max-h-72 overflow-y-auto thin-scroll">
          {reviewed.map((p) => (
            <div key={p.id} className="flex items-center gap-3 p-3 border-b border-white/5 last:border-0 text-sm">
              <span className="text-zinc-300 flex-1 truncate">{p.userName} &middot; {planLabel(p.plan)} &middot; {kz(p.amountKz)}</span>
              <span className="text-xs text-zinc-600 hidden sm:block">{fmtDate(p.createdAt)}</span>
              <StatusBadge status={p.status} />
            </div>
          ))}
        </div>
      </div>

      <Dialog open={Boolean(proofView)} onOpenChange={(v) => !v && setProofView(null)}>
        <DialogContent className="bg-black border-white/10 text-white max-w-xl">
          <DialogHeader>
            <DialogTitle className="font-manrope">Comprovativo de assinatura</DialogTitle>
          </DialogHeader>
          {proofView?.startsWith('data:image') ? (
            <img src={proofView} alt="Comprovativo" className="max-h-[60vh] rounded-lg border border-white/10" />
          ) : (
            <a href={proofView ?? '#'} target="_blank" rel="noopener noreferrer" className="text-[#ef233c] underline underline-offset-4">
              Abrir comprovativo (PDF)
            </a>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function AdminOrdersSection() {
  const { toast } = useToast()
  const [orders, setOrders] = useState<OrderRow[]>([])
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState('all')
  const [q, setQ] = useState('')
  const [detail, setDetail] = useState<OrderFull | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [acting, setActing] = useState(false)

  async function load() {
    setLoading(true)
    try {
      const params = new URLSearchParams({ scope: 'all' })
      if (status !== 'all') params.set('status', status)
      if (q.trim()) params.set('q', q.trim())
      const data = await apiGet<{ orders: OrderRow[] }>(`/api/orders?${params.toString()}`)
      setOrders(data.orders)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [status])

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
    try {
      await apiSend(`/api/orders/${detail.id}`, 'PATCH', { action, reason: rejectReason })
      toast({
        title: action === 'approve' ? 'Encomenda aprovada' : 'Encomenda recusada',
        description: action === 'approve' ? 'Webhooks, Meta CAPI e UTMify disparados para o vendedor.' : undefined,
      })
      setDetail(null)
      await load()
    } catch (e) {
      toast({ title: 'Erro', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setActing(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold font-manrope text-white">Encomendas (todas as lojas)</h2>
          <p className="text-sm text-zinc-500">
            {orders.length} encomendas &middot; GMV aprovado: {kz(orders.filter((o) => o.status === 'APPROVED').reduce((a, o) => a + o.totalKz, 0))}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
          onClick={() =>
            downloadCsv(
              'rivo-admin-encomendas.csv',
              orders.map((o) => ({
                Numero: o.number,
                Vendedor: o.sellerName,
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
        >
          Exportar CSV
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <Input
          className="bg-white/5 border-white/10 flex-1"
          placeholder="Pesquisar por numero, cliente, email, produto ou vendedor"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && load()}
        />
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
        <p className="text-sm text-zinc-500">A carregar encomendas...</p>
      ) : orders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 p-12 text-center">
          <ShoppingCart className="w-10 h-10 text-zinc-700 mx-auto mb-3" />
          <p className="text-zinc-400">Nenhuma encomenda encontrada com estes filtros.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] max-h-[36rem] overflow-y-auto thin-scroll">
          {orders.map((o) => (
            <button
              key={o.id}
              onClick={() => void openDetail(o.id)}
              className="w-full flex flex-col md:flex-row md:items-center gap-2 md:gap-3 p-4 border-b border-white/5 last:border-0 text-left hover:bg-white/[0.03] transition-colors"
            >
              <span className="text-xs text-zinc-600 font-mono w-14">#{o.number}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white font-medium truncate">
                  {o.productTitle} <span className="text-zinc-600">&middot; {o.sellerName}</span>
                </p>
                <p className="text-xs text-zinc-500 truncate">{o.buyerName} &middot; {o.buyerEmail}</p>
              </div>
              <span className="text-sm text-white font-semibold font-manrope whitespace-nowrap">{kz(o.totalKz)}</span>
              {o.aiVerdict ? <AiVerdictBadge verdict={o.aiVerdict} /> : null}
              <StatusBadge status={o.status} />
              <span className="text-xs text-zinc-600 whitespace-nowrap hidden lg:block">{fmtDate(o.createdAt)}</span>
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
                  <div><p className="text-zinc-600 text-xs">Vendedor</p>{detail.sellerName ?? '-'}</div>
                  <div><p className="text-zinc-600 text-xs">Total</p><span className="font-bold text-white font-manrope">{kz(detail.totalKz)}</span></div>
                  <div><p className="text-zinc-600 text-xs">Comprador</p>{detail.buyerName} {detail.buyerEmail ? `(${detail.buyerEmail})` : ''}</div>
                  <div><p className="text-zinc-600 text-xs">Metodo</p>{providerLabel(detail.provider)}</div>
                  <div><p className="text-zinc-600 text-xs">Pagamento</p>Ent. {detail.entity} / Ref. {detail.reference}</div>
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
                        <Check className="w-4 h-4 mr-1" /> Aprovar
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

/* ================= Produtos (todas as lojas) ================= */

function AdminProductsSection() {
  return <ProductsSection adminView />
}

function ReportsSection() {
  const { data, loading } = useOverview()
  const revenueData = (data?.reports.revenueByPlan ?? []).map((r) => ({ plano: planLabel(r.plan), receita: r.kz, vendas: r.count }))
  const ordersData = (data?.reports.ordersByDay ?? []).map((o) => ({ dia: o.date.slice(5), encomendas: o.count }))

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold font-manrope text-white">Relatorios</h2>
        <p className="text-sm text-zinc-500">Receita dos planos RIVO, activacoes e volume de encomendas.</p>
      </div>

      {loading ? (
        <p className="text-sm text-zinc-500">A calcular relatorios...</p>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { label: 'Receita dos planos', value: kz(data?.stats.planRevenueKz ?? 0), hint: 'Soma de todos os pagamentos de planos aprovados' },
              { label: 'Conversao para plano pago', value: String(data?.stats.convertedUsers ?? 0), hint: 'Vendedores com pagamento aprovado' },
              { label: 'Activações de assinaturas', value: String(data?.stats.activeSubs ?? 0), hint: 'Assinaturas pagas dentro da validade' },
              { label: 'GMV aprovado', value: kz(data?.stats.gmvKz ?? 0), hint: `${data?.stats.ordersApproved ?? 0} de ${data?.stats.ordersCount ?? 0} encomendas` },
              { label: 'Saldo dos produtores', value: kz(data?.stats.producersBalanceKz ?? 0), hint: 'Somatorio do saldo dos produtores em Kwanzas' },
            ].map((c) => (
              <div key={c.label} className="rounded-xl border border-white/10 bg-white/[0.02] p-5">
                <p className="text-xs uppercase tracking-widest text-zinc-500 font-manrope mb-2">{c.label}</p>
                <p className="text-2xl font-bold font-manrope text-white">{c.value}</p>
                <p className="text-xs text-zinc-600 mt-1">{c.hint}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6">
            <h3 className="font-semibold font-manrope text-white mb-4">Receita por plano</h3>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={revenueData}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis dataKey="plano" tick={{ fill: '#71717a', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#71717a', fontSize: 11 }} axisLine={false} tickLine={false} width={50} />
                  <ChartTooltip contentStyle={{ background: '#000', border: '1px solid rgba(239,35,60,0.4)', borderRadius: 12, color: '#fff' }} />
                  <Bar dataKey="receita" fill="#ef233c" radius={[6, 6, 0, 0]} name="Kz" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6">
            <h3 className="font-semibold font-manrope text-white mb-4">Encomendas (14 dias)</h3>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={ordersData}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis dataKey="dia" tick={{ fill: '#71717a', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#71717a', fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} width={30} />
                  <ChartTooltip contentStyle={{ background: '#000', border: '1px solid rgba(239,35,60,0.4)', borderRadius: 12, color: '#fff' }} />
                  <Bar dataKey="encomendas" fill="#ef233c" radius={[6, 6, 0, 0]} name="Encomendas" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function WebhookDeliveriesList() {
  const [deliveries, setDeliveries] = useState<WebhookDeliveryRow[]>([])
  useEffect(() => {
    apiGet<{ deliveries: WebhookDeliveryRow[] }>('/api/webhooks')
      .then((d) => setDeliveries(d.deliveries ?? []))
      .catch(() => {})
  }, [])
  if (deliveries.length === 0) return null
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02]">
      <div className="p-4 border-b border-white/5 flex items-center justify-between">
        <h3 className="font-semibold font-manrope text-white">Ultimas entregas (disparos reais)</h3>
        <Sparkles className="w-4 h-4 text-[#ef233c]" />
      </div>
      <div className="max-h-72 overflow-y-auto thin-scroll">
        {deliveries.map((d) => (
          <div key={d.id} className="flex items-center gap-3 p-3 border-b border-white/5 last:border-0 text-xs">
            <span
              className={`inline-flex px-2 py-0.5 rounded-full border font-semibold whitespace-nowrap ${
                d.status === 'SUCCESS'
                  ? 'bg-green-500/15 text-green-300 border-green-500/40'
                  : 'bg-red-950/50 text-red-300 border-red-900'
              }`}
            >
              {d.status === 'SUCCESS' ? `OK ${d.statusCode ?? ''}` : `FALHOU ${d.statusCode ?? ''}`}
            </span>
            <Badge variant="outline" className="border-white/15 text-zinc-400 text-[10px] w-fit shrink-0">{d.event}</Badge>
            <span className="text-zinc-400 truncate flex-1 font-mono">{d.webhook?.url ?? ''}</span>
            {d.error && <span className="text-red-400 truncate max-w-40 hidden md:block" title={d.error}>{d.error}</span>}
            <span className="text-zinc-600 whitespace-nowrap">{fmtDateTime(d.createdAt)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function WebhooksSection() {
  const { toast } = useToast()
  const { data, loading, load } = useOverview()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [form, setForm] = useState({ plan: 'STARTER', url: '', secret: '', events: 'order.approved,subscription.approved' })

  async function create() {
    try {
      await apiSend('/api/webhooks', 'POST', form)
      toast({ title: 'Webhook criado', description: `Cada plano tem o seu proprio endpoint.` })
      setDialogOpen(false)
      load()
    } catch (e) {
      toast({ title: 'Erro', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    }
  }

  async function test(id: string) {
    await apiSend('/api/admin/overview', 'POST', { action: 'testWebhook', webhookId: id })
    toast({ title: 'Webhook testado', description: 'O teste envia um evento tecnico e nao altera pagamentos nem assinaturas.' })
    load()
  }

  async function toggleActive(id: string, active: boolean) {
    await apiSend('/api/webhooks', 'PATCH', { id, active })
    load()
  }

  async function remove(id: string) {
    await apiSend(`/api/webhooks?id=${id}`, 'DELETE')
    toast({ title: 'Webhook removido' })
    load()
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold font-manrope text-white">Webhooks</h2>
          <p className="text-sm text-zinc-500">Configura e testa os webhooks dos planos Starter, Pro e Business da RIVO. Cada plano tem o seu proprio endpoint.</p>
        </div>
        <Button className="bg-[#ef233c] hover:bg-red-700 text-white" onClick={() => setDialogOpen(true)}>
          Novo webhook
        </Button>
      </div>

      {loading ? (
        <p className="text-sm text-zinc-500">A carregar webhooks...</p>
      ) : (data?.webhooks ?? []).length === 0 ? (
        <p className="text-sm text-zinc-500 rounded-xl border border-dashed border-white/15 p-10 text-center">Nenhum webhook configurado.</p>
      ) : (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] max-h-[30rem] overflow-y-auto thin-scroll">
          {data?.webhooks.map((w) => (
            <div key={w.id} className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 border-b border-white/5 last:border-0">
              <Badge variant="outline" className="border-[#ef233c]/40 text-red-200 text-[10px] w-fit">{w.plan}</Badge>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white truncate font-mono text-xs">{w.url}</p>
                <p className="text-xs text-zinc-600 truncate">{w.events}</p>
              </div>
              <Switch checked={w.active} onCheckedChange={(v) => void toggleActive(w.id, v)} aria-label="Activar webhook" />
              <Button variant="outline" size="sm" className="border-white/10 bg-white/5 text-zinc-300 text-xs" onClick={() => void test(w.id)}>
                <Zap className="w-3 h-3 mr-1" /> Testar
              </Button>
              <Button variant="ghost" size="icon" className="text-zinc-500 hover:text-red-400" onClick={() => void remove(w.id)} aria-label="Remover webhook">
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          ))}
        </div>
      )}

      <WebhookDeliveriesList />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="bg-black border-white/10 text-white max-w-md">
          <DialogHeader>
            <DialogTitle className="font-manrope">Novo webhook</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Plano</Label>
              <Select value={form.plan} onValueChange={(v) => setForm({ ...form, plan: v })}>
                <SelectTrigger className="bg-white/5 border-white/10 text-white"><SelectValue /></SelectTrigger>
                <SelectContent className="bg-black border-white/10 text-white">
                  {PLANS.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Endpoint (HTTPS)</Label>
              <Input className="bg-white/5 border-white/10" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://teusistema.com/webhooks/rivo" />
            </div>
            <div className="space-y-1.5">
              <Label>Segredo (opcional)</Label>
              <Input className="bg-white/5 border-white/10" value={form.secret} onChange={(e) => setForm({ ...form, secret: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Eventos</Label>
              <Input className="bg-white/5 border-white/10" value={form.events} onChange={(e) => setForm({ ...form, events: e.target.value })} />
            </div>
            <Button className="w-full bg-[#ef233c] hover:bg-red-700 text-white" onClick={create}>Criar webhook</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function AuditSection() {
  const { data, loading } = useOverview()
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold font-manrope text-white">Auditoria</h2>
        <p className="text-sm text-zinc-500">Registo de accoes administrativas e tecnicas.</p>
      </div>
      {loading ? (
        <p className="text-sm text-zinc-500">A carregar registos...</p>
      ) : (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] max-h-[36rem] overflow-y-auto thin-scroll">
          {(data?.audits ?? []).map((a) => (
            <div key={a.id} className="flex items-center gap-3 p-3 border-b border-white/5 last:border-0 text-sm">
              <Badge variant="outline" className="border-white/15 text-zinc-400 text-[10px] w-fit shrink-0">{a.action}</Badge>
              <span className="text-zinc-400 flex-1 truncate">
                {a.actorName}
                {a.meta ? ` — ${a.meta}` : ''}
              </span>
              <span className="text-xs text-zinc-600 whitespace-nowrap">{fmtDateTime(a.createdAt)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
