'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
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
  Check,
  Download,
  FileText,
  Gem,
  Layers,
  Link2,
  Package,
  Pencil,
  Plug,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Settings,
  ShoppingCart,
  Trash2,
  TrendingUp,
  Users,
  X,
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
  type Bump,
  type Customer,
  type Integration,
  type Metrics,
  type OrderFull,
  type OrderRow,
  type Product,
  type SessionUser,
  type Subscription,
  type SubscriptionPayment,
} from '@/components/rivo/api'
import { CATEGORY_OPTIONS, PLANS, PRODUCT_TYPE_OPTIONS, fmtDate, fmtDateTime, kz, planLabel, providerLabel, statusLabel } from '@/lib/rivo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'

type Section = 'dashboard' | 'products' | 'sales' | 'customers' | 'bumps' | 'tracking' | 'integrations' | 'subscription' | 'notifications' | 'settings'

const NAV: Array<{ id: Section; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { id: 'products', label: 'Produtos', icon: Package },
  { id: 'sales', label: 'Vendas', icon: ShoppingCart },
  { id: 'customers', label: 'Clientes', icon: Users },
  { id: 'bumps', label: 'Order Bumps', icon: Layers },
  { id: 'tracking', label: 'Tracking', icon: Radar },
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
  const [section, setSection] = useState<Section>(initialSection ?? 'dashboard')
  const [unread, setUnread] = useState(0)
  const [sidebarOpen, setSidebarOpen] = useState(false)

  useEffect(() => {
    apiGet<{ unread: number }>('/api/auth/me')
      .then((d) => setUnread(d.unread))
      .catch(() => {})
  }, [section])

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
          } lg:block fixed lg:sticky top-[57px] lg:top-0 left-0 w-64 h-[calc(100vh-57px)] z-30 bg-[#050505] border-r border-white/5 p-4 self-start`}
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
          {section === 'customers' && <CustomersSection />}
          {section === 'bumps' && <BumpsSection />}
          {section === 'tracking' && <TrackingSection />}
          {section === 'integrations' && <IntegrationsSection />}
          {section === 'subscription' && <SubscriptionSection />}
          {section === 'notifications' && <NotificationsPanel />}
          {section === 'settings' && (
            <div className="space-y-6">
              <ProfilePanel user={user} onUpdated={() => {}} />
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
  active: true,
}

function ProductsSection() {
  const { toast } = useToast()
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [form, setForm] = useState({ ...emptyProductForm })
  const [saving, setSaving] = useState(false)

  async function load() {
    setLoading(true)
    try {
      const data = await apiGet<{ products: Product[] }>('/api/products')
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
      active: p.active,
    })
    setDialogOpen(true)
  }

  async function handleFile(field: 'coverUrl' | 'bannerUrl' | 'fileUrl', file: File) {
    const limits: Record<string, number> = { coverUrl: 5, bannerUrl: 5, fileUrl: 50 }
    if (file.size > limits[field] * 1024 * 1024) {
      toast({ title: `O ficheiro nao pode exceder ${limits[field]} MB`, variant: 'destructive' })
      return
    }
    const url = await fileToDataUrl(file)
    if (field === 'fileUrl') setForm((f) => ({ ...f, fileUrl: url, fileName: file.name }))
    else setForm((f) => ({ ...f, [field]: url }))
    toast({ title: 'Ficheiro carregado com seguranca.', description: `${field === 'fileUrl' ? 'Guardado de forma privada. O comprador so recebe acesso depois de aprovar o pagamento.' : ''}` })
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
        deliveryLink: form.deliveryLink || null,
        coverUrl: form.coverUrl,
        bannerUrl: form.bannerUrl,
        fileUrl: form.fileUrl,
        fileName: form.fileName,
        active: form.active,
      }
      if (form.id) {
        await apiSend(`/api/products/${form.id}`, 'PATCH', payload)
        toast({ title: 'Produto actualizado' })
      } else {
        await apiSend('/api/products', 'POST', payload)
        toast({ title: 'Produto criado', description: 'Partilha o link do checkout com os teus clientes.' })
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
    const url = `${window.location.origin}/?p=${p.id}`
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
        <DialogContent className="bg-black border-white/10 text-white max-w-2xl max-h-[85vh] overflow-y-auto thin-scroll">
          <DialogHeader>
            <DialogTitle className="font-manrope">{form.id ? 'Editar produto' : 'Novo produto'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Titulo *</Label>
                <Input className="bg-white/5 border-white/10" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ex.: Curso de vendas pelo WhatsApp" />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Headline do checkout (opcional)</Label>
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
              <div className="space-y-1.5">
                <Label>Preco (Kz) *</Label>
                <Input type="number" className="bg-white/5 border-white/10" value={form.priceKz} onChange={(e) => setForm({ ...form, priceKz: e.target.value })} placeholder="7500" />
              </div>
              <div className="space-y-1.5">
                <Label>Preco promocional (Kz)</Label>
                <Input type="number" className="bg-white/5 border-white/10" value={form.promoPriceKz} onChange={(e) => setForm({ ...form, promoPriceKz: e.target.value })} placeholder="5000" />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Descricao</Label>
                <Textarea className="bg-white/5 border-white/10 min-h-20" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>

              <div className="space-y-1.5">
                <Label>Capa (JPG, PNG ou WEBP ate 5 MB)</Label>
                <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-white/20 p-3 cursor-pointer hover:border-[#ef233c] transition-colors text-sm text-zinc-400">
                  {form.coverUrl ? 'Substituir capa' : 'Carregar capa'}
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile('coverUrl', f) }} />
                </label>
                {form.coverUrl && <p className="text-[11px] text-zinc-600">Aparece no catalogo e no checkout.</p>}
              </div>
              <div className="space-y-1.5">
                <Label>Banner do checkout (16:5, ate 5 MB)</Label>
                <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-white/20 p-3 cursor-pointer hover:border-[#ef233c] transition-colors text-sm text-zinc-400">
                  {form.bannerUrl ? 'Substituir banner' : 'Carregar banner'}
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile('bannerUrl', f) }} />
                </label>
                {form.bannerUrl && <p className="text-[11px] text-zinc-600">Aparece no topo do checkout deste produto.</p>}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label>Ficheiro do produto (ebook PDF, ZIP, EPUB — ate 50 MB)</Label>
                <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-white/20 p-3 cursor-pointer hover:border-[#ef233c] transition-colors text-sm text-zinc-400">
                  {form.fileUrl ? `Substituir ficheiro` : 'Carregar ficheiro privado'}
                  <input type="file" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile('fileUrl', f) }} />
                </label>
                {form.fileName && <p className="text-[11px] text-zinc-500">Ficheiro: {form.fileName}</p>}
                <p className="text-[11px] text-zinc-600">Guardado de forma privada. O comprador so recebe acesso depois de aprovares o pagamento.</p>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Ou ligacao externa de entrega (HTTPS, opcional)</Label>
                <Input className="bg-white/5 border-white/10" value={form.deliveryLink} onChange={(e) => setForm({ ...form, deliveryLink: e.target.value })} placeholder="https://drive.google.com/..." />
                <p className="text-[11px] text-zinc-600">Alternativa ao ficheiro: Google Drive, area de membros, etc. So e revelada apos aprovacao.</p>
              </div>

              <div className="flex items-center justify-between sm:col-span-2">
                <Label>Produto activo (visivel no catalogo)</Label>
                <Switch checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} />
              </div>
            </div>

            <Button className="w-full bg-[#ef233c] hover:bg-red-700 text-white" disabled={saving} onClick={save}>
              {saving ? 'A guardar...' : form.id ? 'Guardar alteracoes' : 'Publicar produto'}
            </Button>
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

/* ================= Clientes ================= */

function CustomersSection() {
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    apiGet<{ customers: Customer[] }>('/api/customers')
      .then((d) => setCustomers(d.customers))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold font-manrope text-white">Clientes</h2>
        <p className="text-sm text-zinc-500">Compradores agregados por email, ordenados por valor gasto.</p>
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

function BumpsSection() {
  const { toast } = useToast()
  const [products, setProducts] = useState<Product[]>([])
  const [productId, setProductId] = useState('')
  const [bumps, setBumps] = useState<Bump[]>([])
  const [dialogOpen, setDialogOpen] = useState(false)
  const [form, setForm] = useState({ id: '', title: '', description: '', priceKz: '' })

  useEffect(() => {
    apiGet<{ products: Product[] }>('/api/products')
      .then((d) => {
        setProducts(d.products)
        if (d.products.length > 0 && !productId) setProductId(d.products[0].id)
      })
      .catch(() => {})

  }, [])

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
                <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>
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

function TrackingSection() {
  const { toast } = useToast()
  const [integrations, setIntegrations] = useState<Integration[]>([])
  const [pixelId, setPixelId] = useState('')
  const [utmifyToken, setUtmifyToken] = useState('')
  const [utmifyActive, setUtmifyActive] = useState(true)
  const [orders, setOrders] = useState<OrderRow[]>([])

  useEffect(() => {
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
  }, [])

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

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold font-manrope text-white">Tracking</h2>
        <p className="text-sm text-zinc-500">Acompanha eventos e conversoes das tuas campanhas. Atribui vendas as campanhas, anuncios e origens de trafego atraves dos parametros UTM.</p>
      </div>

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
                <span className="text-zinc-300 truncate flex-1">{o.productTitle}</span>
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

function IntegrationsSection() {
  const { toast } = useToast()
  const [paypay, setPaypay] = useState({ accountName: '', entity: '' })
  const [ekwanza, setEkwanza] = useState({ entity: '' })
  const [multicaixa, setMulticaixa] = useState({ accountName: '' })

  useEffect(() => {
    apiGet<{ integrations: Integration[] }>('/api/integrations').then((d) => {
      const pp = d.integrations.find((i) => i.provider === 'PAYPAY')
      setPaypay({ accountName: pp?.accountName ?? '', entity: pp?.entity ?? '' })
      const ek = d.integrations.find((i) => i.provider === 'EKWANZA')
      setEkwanza({ entity: ek?.entity ?? '' })
      const mc = d.integrations.find((i) => i.provider === 'MULTICAIXA')
      setMulticaixa({ accountName: mc?.accountName ?? '' })
    })
  }, [])

  async function save() {
    try {
      await apiSend('/api/integrations', 'PUT', {
        integrations: [
          { provider: 'PAYPAY', ...paypay },
          { provider: 'EKWANZA', ...ekwanza },
          { provider: 'MULTICAIXA', ...multicaixa },
        ],
      })
      toast({ title: 'Dados de pagamento guardados.', description: 'Usa os dados da tua propria conta. Os comprovativos devem ser conferidos antes de confirmar um pagamento.' })
    } catch (e) {
      toast({ title: 'Erro ao guardar', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h2 className="text-2xl font-bold font-manrope text-white">Integracoes</h2>
        <p className="text-sm text-zinc-500">Disponibiliza pagamentos por referencia atraves de PayPay e E-Kwanza e acompanha o estado das encomendas.</p>
      </div>

      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 space-y-4">
        <h3 className="font-semibold font-manrope text-white">PayPay</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Nome da conta</Label>
            <Input className="bg-white/5 border-white/10" value={paypay.accountName} onChange={(e) => setPaypay({ ...paypay, accountName: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>Entidade PayPay</Label>
            <Input className="bg-white/5 border-white/10" value={paypay.entity} onChange={(e) => setPaypay({ ...paypay, entity: e.target.value })} placeholder="Ex.: 0045" />
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 space-y-4">
        <h3 className="font-semibold font-manrope text-white">E-Kwanza</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Entidade E-Kwanza</Label>
            <Input className="bg-white/5 border-white/10" value={ekwanza.entity} onChange={(e) => setEkwanza({ entity: e.target.value })} placeholder="Ex.: 00100" />
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 space-y-4">
        <h3 className="font-semibold font-manrope text-white">Multicaixa Express</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Numero / conta associada</Label>
            <Input className="bg-white/5 border-white/10" value={multicaixa.accountName} onChange={(e) => setMulticaixa({ accountName: e.target.value })} placeholder="+244 9XX XXX XXX" />
          </div>
        </div>
      </div>

      <Button className="bg-[#ef233c] hover:bg-red-700 text-white" onClick={save}>
        Guardar dados de pagamento
      </Button>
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
