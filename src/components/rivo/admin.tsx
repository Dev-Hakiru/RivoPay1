'use client'

import { useCallback, useEffect, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts'
import {
  Bell,
  Check,
  FileSearch,
  FileText,
  Gem,
  Layers,
  LogOut,
  Loader2,
  Package,
  Plug,
  Radar,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Trash2,
  Users,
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
  type AdminProduct,
  type OrderFull,
  type OrderRow,
  type SessionUser,
  type WebhookDeliveryRow,
} from '@/components/rivo/api'
import { AiAnalysisPanel, AiVerdictBadge } from '@/components/rivo/ai-panel'
import { BumpsSection, CustomersSection, ProofsSection, TrackingSection } from '@/components/rivo/producer'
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
          } lg:block fixed lg:sticky top-[57px] lg:top-0 left-0 w-64 h-[calc(100vh-57px)] z-30 bg-[#050505] border-r border-white/5 p-4 self-start`}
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

function SellersSection() {
  const { toast } = useToast()
  const { data, loading, load } = useOverview()
  const [planTarget, setPlanTarget] = useState<AdminOverview['sellers'][number] | null>(null)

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
        <p className="text-sm text-zinc-500">{data?.stats.sellers ?? 0} produtores registados na plataforma.</p>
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
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <span className="flex items-center gap-1"><Package className="w-3 h-3" /> {s.productsCount} produtos</span>
                <span>{s.approvedOrders} vendas &middot; {kz(s.approvedKz)}</span>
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
    </div>
  )
}
