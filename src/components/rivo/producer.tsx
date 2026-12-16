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
  FileText,
  Gem,
  Layers,
  Package,
  Plug,
  Radar,
  RefreshCw,
  Settings,
  ShoppingCart,
  TrendingUp,
  Users,
  Volume2,
  VolumeX,
  Wallet,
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
  type Metrics,
  type SessionUser,
  type Subscription,
  type SubscriptionPayment,
} from '@/components/rivo/api'
import { fmtDate, kz, planLabel } from '@/lib/rivo'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { AgentSection, AgentTeaserCard } from './producer-agent'
import { PushNotificationsCard } from './push-notifications'
import { BumpsSection, ProductsSection } from './producer-catalog'
import { IntegrationsSection, SubscriptionSection } from './producer-integrations'
import { CustomersSection, ProofsSection, SalesSection, TrackingSection } from './producer-sales'
import {
  getMuteServerSnapshot,
  getMuteSnapshot,
  muteStore,
  playSaleChime,
  StatCard,
  StatusBadge,
  subscribeMute,
} from './producer-shared'

type Section = 'dashboard' | 'products' | 'sales' | 'proofs' | 'customers' | 'bumps' | 'tracking' | 'agent' | 'integrations' | 'subscription' | 'notifications' | 'settings'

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
              <PushNotificationsCard />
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

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-4">
        <StatCard label="Saldo disponivel" value={kz(metrics?.balanceKz ?? 0)} hint="Soma das vendas aprovadas e ajustes da equipa RIVO" icon={Wallet} />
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

export { BumpsSection, ProductsSection }
export { CustomersSection, ProofsSection, TrackingSection }
