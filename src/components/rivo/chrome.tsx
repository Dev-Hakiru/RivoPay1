'use client'

import { useEffect, useState } from 'react'
import { ArrowRight, Gem, LogOut, Wallet, X } from 'lucide-react'
import { apiSend, apiGet, type SessionUser, type Subscription, type NotificationItem } from '@/components/rivo/api'
import { kz } from '@/lib/rivo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/hooks/use-toast'

export function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const box = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-5 h-5'
  const text = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg'
  return (
    <div className="flex items-center gap-2">
      <div className={`${box} bg-[#ef233c] rounded-sm rotate-45 shadow-[0_0_12px_rgba(239,35,60,0.6)]`} />
      <span className={`${text} font-bold font-manrope tracking-tight text-white`}>RIVO</span>
    </div>
  )
}

export function RivoBackground({ dim = false }: { dim?: boolean }) {
  return (
    <div className="fixed inset-0 -z-10 pointer-events-none" aria-hidden="true">
      <div className={`absolute inset-0 ${dim ? 'bg-black' : 'bg-gradient-to-b from-[#1a0505] to-black'}`} />
      {!dim && (
        <>
          <div className="absolute top-0 left-0 w-[1px] h-[1px] bg-transparent stars-1 animate-[animStar_50s_linear_infinite]" />
          <div className="absolute top-0 left-0 w-[2px] h-[2px] bg-transparent stars-2 animate-[animStar_80s_linear_infinite]" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-[#ef233c]/5 rounded-full blur-[120px]" />
        </>
      )}
      <div className="absolute inset-0 rivo-grid-bg" />
    </div>
  )
}

export function ShinyCta({
  children,
  onClick,
  type = 'button',
  className = '',
}: {
  children: React.ReactNode
  onClick?: () => void
  type?: 'button' | 'submit'
  className?: string
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      className={`shiny-cta group ${className}`}
      style={{ padding: '0.85rem 2rem' }}
    >
      <span className="relative z-10 flex items-center gap-2 text-white font-medium font-manrope">{children}</span>
    </button>
  )
}

export function AppFooter() {
  return (
    <footer className="relative z-10 mt-auto border-t border-white/5 bg-black/60 backdrop-blur-sm">
      <div className="max-w-7xl mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-[10px] uppercase tracking-widest text-zinc-600">
        <div className="flex items-center gap-2">
          <Logo size="sm" />
          <span className="ml-2">Vende mais. Gere tudo num so lugar.</span>
        </div>
        <div className="flex gap-6">
          <span>PayPay</span>
          <span>E-Kwanza</span>
        </div>
        <p>&copy; {new Date().getFullYear()} RIVO. Todos os direitos reservados.</p>
      </div>
    </footer>
  )
}

export function LandingFooter() {
  return (
    <footer className="relative z-[60] mt-auto bg-black border-t border-zinc-900 pt-12 pb-6 overflow-hidden">
      <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 md:grid-cols-4 gap-10 mb-8 relative z-10">
        <div className="md:col-span-2">
          <div className="mb-4">
            <Logo size="lg" />
          </div>
          <p className="text-zinc-500 max-w-xs leading-relaxed text-sm">
            A tua plataforma para vender produtos digitais em Angola. Cria produtos, recebe pagamentos por
            referencia e acompanha as tuas vendas sem comissao por venda.
          </p>
        </div>
        <div>
          <h4 className="text-xs font-bold text-[#ef233c] uppercase tracking-widest mb-4 font-manrope">Plataforma</h4>
          <ul className="space-y-3 text-zinc-400 text-sm">
            <li><a href="#passos" className="hover:text-white transition-colors">Como funciona</a></li>
            <li><a href="#features" className="hover:text-white transition-colors">Features</a></li>
            <li><a href="#precos" className="hover:text-white transition-colors">Precos</a></li>
            <li><a href="#faq" className="hover:text-white transition-colors">FAQ</a></li>
          </ul>
        </div>
        <div>
          <h4 className="text-xs font-bold text-[#ef233c] uppercase tracking-widest mb-4 font-manrope">Pagamentos</h4>
          <ul className="space-y-3 text-zinc-400 text-sm">
            <li>PayPay (referencia)</li>
            <li>E-Kwanza (referencia)</li>
            <li>Comprovativo manual</li>
          </ul>
        </div>
      </div>
      {/* Watermark fully rendered with a soft fade — never clipped mid-glyph. */}
      <div className="relative overflow-hidden pointer-events-none select-none" aria-hidden="true">
        <div
          className="text-center text-[clamp(72px,11vw,160px)] leading-[0.95] font-bold font-manrope tracking-tighter text-stroke opacity-30"
          style={{
            maskImage: 'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.55) 60%, transparent 100%)',
            WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.55) 60%, transparent 100%)',
          }}
        >
          RIVO
        </div>
      </div>
      <div className="max-w-7xl mx-auto px-6 border-t border-zinc-900 pt-6 mt-2 flex flex-col md:flex-row items-center justify-between text-zinc-600 text-[10px] uppercase tracking-widest gap-3 relative z-10">
        <p>&copy; {new Date().getFullYear()} RIVO. Checkout processado pela RIVO.</p>
        <div className="flex gap-6">
          <span>Twitter</span>
          <span>LinkedIn</span>
          <span>GitHub</span>
        </div>
      </div>
    </footer>
  )
}

export function AuthDialog({
  open,
  onOpenChange,
  defaultTab = 'register',
  onSuccess,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  defaultTab?: 'login' | 'register'
  onSuccess: () => void
}) {
  const { toast } = useToast()
  const [tab, setTab] = useState<'login' | 'register'>(defaultTab)
  const [busy, setBusy] = useState(false)
  const [loginForm, setLoginForm] = useState({ email: '', password: '' })
  const [regForm, setRegForm] = useState({ name: '', email: '', phone: '', password: '' })

  useEffect(() => {
    setTab(defaultTab)
  }, [defaultTab, open])

  async function submitLogin() {
    setBusy(true)
    try {
      await apiSend('/api/auth/login', 'POST', loginForm)
      toast({ title: 'Sessao iniciada', description: 'Bem-vindo de volta.' })
      onSuccess()
    } catch (e) {
      toast({ title: 'Nao foi possivel entrar', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  async function submitRegister() {
    setBusy(true)
    try {
      await apiSend('/api/auth/register', 'POST', regForm)
      toast({ title: 'Conta criada', description: 'Teste gratuito de 3 dias activado.' })
      onSuccess()
    } catch (e) {
      toast({ title: 'Nao foi possivel registar', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-black border-white/10 text-white max-w-md">
        <DialogHeader>
          <DialogTitle className="font-manrope text-xl">
            {tab === 'login' ? 'Entra na tua conta' : 'Criar conta e comecar teste gratuito'}
          </DialogTitle>
        </DialogHeader>
        <Tabs value={tab} onValueChange={(v) => setTab(v as 'login' | 'register')}>
          <TabsList className="bg-white/5 border border-white/10 w-full">
            <TabsTrigger value="login" className="flex-1 data-[state=active]:bg-[#ef233c] data-[state=active]:text-white">Entrar</TabsTrigger>
            <TabsTrigger value="register" className="flex-1 data-[state=active]:bg-[#ef233c] data-[state=active]:text-white">Registar</TabsTrigger>
          </TabsList>

          <TabsContent value="login" className="space-y-4 mt-4">
            <div className="space-y-1.5">
              <Label htmlFor="login-email">Email</Label>
              <Input
                id="login-email"
                type="email"
                className="bg-white/5 border-white/10"
                value={loginForm.email}
                onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                placeholder="tu@email.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="login-pass">Password</Label>
              <Input
                id="login-pass"
                type="password"
                className="bg-white/5 border-white/10"
                value={loginForm.password}
                onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                placeholder="********"
                onKeyDown={(e) => e.key === 'Enter' && submitLogin()}
              />
            </div>
            <Button
              className="w-full bg-[#ef233c] hover:bg-red-700 text-white font-bold uppercase tracking-wider text-sm"
              disabled={busy}
              onClick={submitLogin}
            >
              {busy ? 'A entrar...' : 'Entrar'}
            </Button>
          </TabsContent>

          <TabsContent value="register" className="space-y-4 mt-4">
            <div className="space-y-1.5">
              <Label htmlFor="reg-name">Nome completo</Label>
              <Input
                id="reg-name"
                className="bg-white/5 border-white/10"
                value={regForm.name}
                onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                placeholder="Ex.: Ana Domingos"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="reg-email">Email</Label>
                <Input
                  id="reg-email"
                  type="email"
                  className="bg-white/5 border-white/10"
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  placeholder="tu@email.com"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="reg-phone">Telefone / WhatsApp</Label>
                <Input
                  id="reg-phone"
                  className="bg-white/5 border-white/10"
                  value={regForm.phone}
                  onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                  placeholder="+244 9XX XXX XXX"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reg-pass">Password</Label>
              <Input
                id="reg-pass"
                type="password"
                className="bg-white/5 border-white/10"
                value={regForm.password}
                onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                placeholder="Minimo 6 caracteres"
              />
            </div>
            <Button
              className="w-full bg-[#ef233c] hover:bg-red-700 text-white font-bold uppercase tracking-wider text-sm"
              disabled={busy}
              onClick={submitRegister}
            >
              {busy ? 'A criar conta...' : 'Criar conta gratis (3 dias)'}
            </Button>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}

export function TopBarUserMenu({ user, onLogout }: { user: SessionUser; onLogout: () => void }) {
  const { toast } = useToast()
  // Saldo do produtor (Kwanzas): o proprio componente busca as metricas para
  // funcionar em qualquer pagina do painel sem alterar os chamadores.
  // Escondido para ADMIN — saldo e conceito de produtor.
  const [balanceKz, setBalanceKz] = useState<number | null>(null)
  const isProducer = user.role === 'PRODUCER'
  useEffect(() => {
    if (!isProducer) return
    let alive = true
    apiGet<{ balanceKz: number }>('/api/metrics')
      .then((d) => {
        if (alive) setBalanceKz(d.balanceKz)
      })
      .catch(() => {
        if (alive) setBalanceKz(null)
      })
    return () => {
      alive = false
    }
  }, [isProducer])
  return (
    <div className="flex items-center gap-3">
      {isProducer && balanceKz !== null && (
        <div
          className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#ef233c]/40 bg-[#ef233c]/10"
          title="Saldo disponivel: creditado quando as tuas encomendas sao aprovadas"
        >
          <Wallet className="w-3.5 h-3.5 text-[#ef233c]" />
          <span className="text-xs font-semibold font-manrope text-white whitespace-nowrap">{kz(balanceKz)}</span>
        </div>
      )}
      <div className="hidden sm:block text-right">
        <div className="text-sm font-semibold font-manrope text-white leading-tight">{user.name}</div>
        <div className="text-[11px] text-zinc-500">{user.role === 'ADMIN' ? 'Administrador' : 'Produtor'}</div>
      </div>
      <Button
        variant="outline"
        size="sm"
        className="border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10 hover:text-white"
        onClick={async () => {
          try {
            await apiSend('/api/auth/logout', 'POST')
            onLogout()
          } catch {
            toast({ title: 'Erro ao sair', variant: 'destructive' })
          }
        }}
      >
        <LogOut className="w-4 h-4 mr-1" /> Sair
      </Button>
    </div>
  )
}

export function SubscriptionBadge({ subscription }: { subscription: Subscription | null }) {
  if (!subscription) return null
  const daysLeft = Math.max(0, Math.ceil((new Date(subscription.expiresAt).getTime() - Date.now()) / 86400000))
  const map: Record<string, { label: string; cls: string }> = {
    TRIALING: { label: `Teste gratuito - ${daysLeft} dia${daysLeft === 1 ? '' : 's'}`, cls: 'bg-white/10 text-zinc-200 border-white/20' },
    ACTIVE: { label: `Plano ${subscription.plan} activo`, cls: 'bg-[#ef233c]/15 text-red-200 border-[#ef233c]/40' },
    EXPIRED: { label: 'Assinatura expirada', cls: 'bg-red-950/60 text-red-300 border-red-900' },
    SUSPENDED: { label: 'Assinatura suspensa', cls: 'bg-red-950/60 text-red-300 border-red-900' },
  }
  const info = map[subscription.status] ?? { label: subscription.status, cls: 'bg-white/10 text-zinc-200 border-white/20' }
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-semibold font-manrope ${info.cls}`}>
      <Gem className="w-3 h-3" /> {info.label}
    </span>
  )
}

export function ExitOfferDialog({
  open,
  onOpenChange,
  onAccept,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  onAccept: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-black border-[#ef233c]/40 text-white max-w-sm text-center">
        <button
          className="absolute right-4 top-4 text-zinc-500 hover:text-white"
          onClick={() => onOpenChange(false)}
          aria-label="Fechar"
        >
          <X className="w-4 h-4" />
        </button>
        <div className="pt-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#ef233c]/15 border border-[#ef233c]/40 text-[#ef233c] text-xs font-bold uppercase tracking-widest font-manrope mb-4">
            Oferta de saida
          </div>
          <h3 className="text-2xl font-bold font-manrope mb-2">Antes de sair, aproveita 50% de desconto</h3>
          <p className="text-sm text-zinc-400 mb-6">
            O desconto e validado pelo servidor e aplica-se apenas ao produto. Os order bumps mantem o preco normal.
          </p>
          <ShinyCta
            className="w-full justify-center"
            onClick={() => {
              onAccept()
              onOpenChange(false)
            }}
          >
            Sim, quero aproveitar <ArrowRight className="w-4 h-4" />
          </ShinyCta>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// Shared notifications panel used by producer + admin workspaces.
export function NotificationsPanel() {
  const [items, setItems] = useState<NotificationItem[]>([])
  const [loading, setLoading] = useState(true)

  async function load() {
    setLoading(true)
    try {
      const data = await apiGet<{ notifications: NotificationItem[] }>('/api/notifications')
      setItems(data.notifications)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  async function markAll() {
    await apiSend('/api/notifications', 'PATCH')
    void load()
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold font-manrope text-white">Notificacoes</h2>
        <Button variant="outline" size="sm" className="border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10" onClick={markAll}>
          Marcar todas como lidas
        </Button>
      </div>
      <div className="rounded-xl border border-white/10 bg-white/[0.02] max-h-[28rem] overflow-y-auto thin-scroll">
        {loading ? (
          <p className="text-sm text-zinc-500 p-6">A carregar notificacoes...</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-zinc-500 p-6">Sem notificacoes por agora.</p>
        ) : (
          items.map((n) => (
            <div
              key={n.id}
              className={`p-4 border-b border-white/5 last:border-0 ${n.read ? 'opacity-60' : 'bg-[#ef233c]/[0.04]'}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-white font-manrope">{n.title}</p>
                  {n.body && <p className="text-sm text-zinc-400 mt-0.5">{n.body}</p>}
                </div>
                <span className="text-[11px] text-zinc-600 whitespace-nowrap">
                  {new Date(n.createdAt).toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

export function ProfilePanel({ user, onUpdated }: { user: SessionUser; onUpdated: (name: string) => void }) {
  const { toast } = useToast()
  const [name, setName] = useState(user.name)
  const [phone, setPhone] = useState(user.phone ?? '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    try {
      const body: Record<string, string> = { name, phone }
      if (newPassword) {
        body.currentPassword = currentPassword
        body.newPassword = newPassword
      }
      const res = await apiSend<{ profile: { name: string } }>('/api/profile', 'PUT', body)
      toast({ title: 'Perfil guardado', description: `Ola, ${res.profile.name}.` })
      onUpdated(res.profile.name)
      setCurrentPassword('')
      setNewPassword('')
    } catch (e) {
      toast({ title: 'Erro ao guardar', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <h2 className="text-2xl font-bold font-manrope text-white">Perfil</h2>
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Nome</Label>
            <Input className="bg-white/5 border-white/10" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Telefone / WhatsApp</Label>
            <Input className="bg-white/5 border-white/10" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Email (fixo)</Label>
            <Input className="bg-white/5 border-white/10" value={user.email} disabled />
          </div>
        </div>
      </div>
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 space-y-4">
        <h3 className="font-semibold font-manrope text-white">Alterar password</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Password actual</Label>
            <Input
              type="password"
              className="bg-white/5 border-white/10"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Nova password</Label>
            <Input
              type="password"
              className="bg-white/5 border-white/10"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
        </div>
      </div>
      <Button className="bg-[#ef233c] hover:bg-red-700 text-white" disabled={busy} onClick={save}>
        {busy ? 'A guardar...' : 'Guardar alteracoes'}
      </Button>
    </div>
  )
}
