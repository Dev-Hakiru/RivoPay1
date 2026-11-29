'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Banknote,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  Loader2,
  Lock,
  Smartphone,
  UploadCloud,
} from 'lucide-react'
import { Logo, RivoBackground, AppFooter, ExitOfferDialog, ShinyCta } from '@/components/rivo/chrome'
import {
  apiGet,
  apiSend,
  fileToDataUrl,
  type CheckoutProduct,
  type PublicBump,
  type CreatedOrder,
} from '@/components/rivo/api'
import { kz, providerLabel, fmtDateTime } from '@/lib/rivo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { useToast } from '@/hooks/use-toast'

type Provider = 'PAYPAY' | 'EKWANZA' | 'MULTICAIXA'

const PROVIDERS: Array<{ id: Provider; label: string; hint: string }> = [
  { id: 'PAYPAY', label: 'PayPay', hint: 'Pagamento por referencia (ATM ou app)' },
  { id: 'EKWANZA', label: 'E-Kwanza', hint: 'Pagamento por referencia' },
  { id: 'MULTICAIXA', label: 'Multicaixa Express', hint: 'Paga pelo app Multicaixa Express' },
]

function injectPixel(pixelId: string) {
  if (typeof window === 'undefined') return
  const w = window as unknown as { fbq?: (...args: unknown[]) => void; _fbq?: unknown }
  if (!w.fbq) {
    const script = document.createElement('script')
    script.async = true
    script.src = 'https://connect.facebook.net/en_US/fbevents.js'
    document.head.appendChild(script)
    const queue: unknown[][] = []
    w.fbq = function (...args: unknown[]) {
      if (args[0] === 'init' && typeof args[1] === 'string') return
      queue.push(args)
    } as unknown as (...args: unknown[]) => void
    void queue
  }
  try {
    w.fbq?.('init', pixelId)
    w.fbq?.('track', 'PageView')
  } catch {
    // pixel is best-effort; checkout must not break
  }
}

export function CheckoutView({ productId, onHome }: { productId: string; onHome: () => void }) {
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [product, setProduct] = useState<CheckoutProduct | null>(null)
  const [bumps, setBumps] = useState<PublicBump[]>([])
  const [pixelId, setPixelId] = useState<string | null>(null)

  const [buyer, setBuyer] = useState({ name: '', email: '', phone: '' })
  const [selectedBumps, setSelectedBumps] = useState<Set<string>>(new Set())
  const [exitApplied, setExitApplied] = useState(false)
  const [exitShown, setExitShown] = useState(false)
  const [provider, setProvider] = useState<Provider>('PAYPAY')
  const [creating, setCreating] = useState(false)
  const [order, setOrder] = useState<CreatedOrder | null>(null)
  const [sendingProof, setSendingProof] = useState(false)
  const utmRef = useRef<Record<string, string>>({})

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search)
    const keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'src', 'sck']
    const utm: Record<string, string> = {}
    keys.forEach((k) => {
      const v = sp.get(k)
      if (v) utm[k] = v
    })
    utmRef.current = utm
  }, [])

  useEffect(() => {
    let alive = true
    setLoading(true)
    apiGet<{ product: CheckoutProduct; bumps: PublicBump[]; pixelId: string | null }>(`/api/products/${productId}`)
      .then((data) => {
        if (!alive) return
        setProduct(data.product)
        setBumps(data.bumps)
        setPixelId(data.pixelId)
        if (data.pixelId) injectPixel(data.pixelId)
      })
      .catch((e) => alive && setLoadError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [productId])

  // Exit-intent: cursor leaves viewport top before any order is created.
  useEffect(() => {
    if (order || exitShown) return
    function onMouseOut(e: MouseEvent) {
      if (e.clientY <= 0 && !exitShown && !order) {
        setExitShown(true)
      }
    }
    document.addEventListener('mouseout', onMouseOut)
    return () => document.removeEventListener('mouseout', onMouseOut)
  }, [order, exitShown])

  const baseProductKz = product
    ? product.promoPriceKz && product.promoPriceKz > 0
      ? product.promoPriceKz
      : product.priceKz
    : 0
  const productKz = exitApplied ? Math.ceil(baseProductKz * 0.5) : baseProductKz
  const bumpKz = bumps.filter((b) => selectedBumps.has(b.id)).reduce((acc, b) => acc + b.priceKz, 0)
  const totalKz = productKz + bumpKz

  async function acceptExit() {
    if (!product) return
    try {
      const res = await apiSend<{ ok: boolean; priceKz: number }>('/api/exit-offer', 'POST', { productId: product.id })
      if (res.ok) {
        setExitApplied(true)
        toast({ title: 'Desconto aplicado', description: '50% de desconto no produto, validado pelo servidor.' })
      }
    } catch (e) {
      toast({ title: 'Oferta indisponivel', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    }
  }

  async function createOrder() {
    if (!product) return
    setCreating(true)
    try {
      const res = await apiSend<{ ok: boolean; order: CreatedOrder }>('/api/checkout', 'POST', {
        productId: product.id,
        buyerName: buyer.name,
        buyerEmail: buyer.email,
        buyerPhone: buyer.phone,
        bumpIds: Array.from(selectedBumps),
        exitOffer: exitApplied,
        provider,
        utm: utmRef.current,
      })
      setOrder(res.order)
      // Track conversion-ish event for the checkout pixel.
      const w = window as unknown as { fbq?: (...args: unknown[]) => void }
      try {
        w.fbq?.('track', 'InitiateCheckout', { value: res.order.totalKz, currency: 'AOA' })
      } catch {
        // ignore
      }
    } catch (e) {
      toast({ title: 'Nao foi possivel registar a encomenda', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setCreating(false)
    }
  }

  async function sendProof(file: File) {
    if (!order) return
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: 'O comprovativo nao pode exceder 10 MB', variant: 'destructive' })
      return
    }
    setSendingProof(true)
    try {
      const dataUrl = await fileToDataUrl(file)
      await apiSend(`/api/checkout/${order.id}`, 'PATCH', { proofName: file.name, proofUrl: dataUrl })
      const w = window as unknown as { fbq?: (...args: unknown[]) => void }
      try {
        w.fbq?.('track', 'Purchase', { value: order.totalKz, currency: 'AOA' })
      } catch {
        // ignore
      }
      onHome()
      window.location.search = `?o=${order.id}`
    } catch (e) {
      toast({ title: 'Erro ao enviar comprovativo', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setSendingProof(false)
    }
  }

  function copy(text: string, what: string) {
    void navigator.clipboard
      .writeText(text)
      .then(() => toast({ title: `${what} copiado` }))
      .catch(() => toast({ title: 'Nao foi possivel copiar', variant: 'destructive' }))
  }

  return (
    <div className="min-h-screen flex flex-col relative z-10">
      <RivoBackground dim />
      <header className="sticky top-0 z-40 px-4 pt-4 bg-gradient-to-b from-black/80 to-transparent">
        <div className="max-w-3xl mx-auto flex items-center justify-between bg-black/60 backdrop-blur-xl border border-white/10 rounded-full px-5 py-2.5">
          <button onClick={onHome} className="flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors">
            <ArrowLeft className="w-4 h-4" /> Catalogo
          </button>
          <Logo size="sm" />
          <span className="flex items-center gap-1.5 text-[11px] text-zinc-500">
            <Lock className="w-3 h-3" /> Checkout seguro
          </span>
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-8">
        {loading ? (
          <div className="flex items-center justify-center py-24 text-zinc-500">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : loadError || !product ? (
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-10 text-center">
            <p className="text-lg text-zinc-300 font-manrope font-semibold mb-2">
              {loadError ?? 'Este produto nao esta disponivel ou o link ja nao e valido.'}
            </p>
            <Button variant="outline" className="mt-4 border-white/10 bg-white/5 text-white" onClick={onHome}>
              Voltar ao catalogo
            </Button>
          </div>
        ) : !order ? (
          <div className="space-y-6">
            {product.bannerUrl && (
              
              <img src={product.bannerUrl} alt={`Banner de ${product.title}`} className="w-full rounded-xl border border-white/10 object-cover max-h-48" />
            )}
            <div className="flex flex-col sm:flex-row gap-5">
              {product.coverUrl &&
                (product.coverUrl.startsWith('data:image') ? (
                  
                  <img src={product.coverUrl} alt={`Capa de ${product.title}`} className="w-full sm:w-40 h-40 rounded-xl border border-white/10 object-cover" />
                ) : null)}
              <div className="flex-1">
                <p className="text-xs uppercase tracking-widest text-[#ef233c] font-bold font-manrope mb-1">
                  {product.category} &middot; por {product.sellerName}
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold font-manrope text-white">{product.headline ?? product.title}</h1>
                <p className="text-sm text-zinc-400 mt-2 whitespace-pre-line line-clamp-6">{product.description}</p>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 space-y-4">
              <h2 className="font-semibold font-manrope text-white">Os teus dados</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="co-name">Nome completo</Label>
                  <Input
                    id="co-name"
                    className="bg-white/5 border-white/10"
                    value={buyer.name}
                    onChange={(e) => setBuyer({ ...buyer, name: e.target.value })}
                    placeholder="Ex.: Joao Silva"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="co-email">Email</Label>
                  <Input
                    id="co-email"
                    type="email"
                    className="bg-white/5 border-white/10"
                    value={buyer.email}
                    onChange={(e) => setBuyer({ ...buyer, email: e.target.value })}
                    placeholder="tu@email.com"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="co-phone">Telefone / WhatsApp</Label>
                  <Input
                    id="co-phone"
                    className="bg-white/5 border-white/10"
                    value={buyer.phone}
                    onChange={(e) => setBuyer({ ...buyer, phone: e.target.value })}
                    placeholder="+244 9XX XXX XXX"
                  />
                </div>
              </div>
            </div>

            {bumps.length > 0 && (
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 space-y-3">
                <h2 className="font-semibold font-manrope text-white">Aproveite e adicione:</h2>
                {bumps.map((b) => (
                  <label
                    key={b.id}
                    className="flex items-start gap-3 rounded-lg border border-white/10 p-4 cursor-pointer hover:border-[#ef233c]/50 transition-colors"
                  >
                    <Checkbox
                      className="mt-1 border-white/30 data-[state=checked]:bg-[#ef233c] data-[state=checked]:border-[#ef233c]"
                      checked={selectedBumps.has(b.id)}
                      onCheckedChange={(v) => {
                        const next = new Set(selectedBumps)
                        if (v) next.add(b.id)
                        else next.delete(b.id)
                        setSelectedBumps(next)
                      }}
                    />
                    <div className="flex-1">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-semibold text-white font-manrope">{b.title}</span>
                        <span className="text-sm font-bold text-[#ef233c]">{kz(b.priceKz)}</span>
                      </div>
                      {b.description && <p className="text-xs text-zinc-400 mt-0.5">{b.description}</p>}
                    </div>
                  </label>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-[#ef233c]/40 bg-[#ef233c]/[0.06] p-6 space-y-4">
              <h2 className="font-semibold font-manrope text-white">Resumo do pedido</h2>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between text-zinc-300">
                  <span>{product.title}</span>
                  <span>{kz(productKz)}</span>
                </div>
                {exitApplied && (
                  <div className="flex justify-between text-[#ef233c]">
                    <span>Desconto de saida (50%)</span>
                    <span>-{kz(Math.ceil(baseProductKz * 0.5))}</span>
                  </div>
                )}
                {bumps
                  .filter((b) => selectedBumps.has(b.id))
                  .map((b) => (
                    <div key={b.id} className="flex justify-between text-zinc-400">
                      <span>Bump: {b.title}</span>
                      <span>{kz(b.priceKz)}</span>
                    </div>
                  ))}
                <div className="border-t border-white/10 pt-3 flex justify-between text-white font-bold font-manrope text-base">
                  <span>Total</span>
                  <span>{kz(totalKz)}</span>
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-zinc-300">Escolha o metodo de pagamento</Label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {PROVIDERS.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setProvider(p.id)}
                      className={`rounded-lg border p-3 text-left transition-all ${
                        provider === p.id
                          ? 'border-[#ef233c] bg-[#ef233c]/10'
                          : 'border-white/10 bg-white/[0.02] hover:border-white/30'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-sm font-semibold text-white">
                        {p.id === 'MULTICAIXA' ? <Smartphone className="w-4 h-4 text-[#ef233c]" /> : <Banknote className="w-4 h-4 text-[#ef233c]" />}
                        {p.label}
                      </div>
                      <div className="text-[11px] text-zinc-500 mt-1">{p.hint}</div>
                    </button>
                  ))}
                </div>
              </div>

              <ShinyCta
                className="w-full justify-center"
                onClick={() => {
                  if (buyer.name.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyer.email)) {
                    toast({ title: 'Preenche o teu nome e email para continuar', variant: 'destructive' })
                    return
                  }
                  void createOrder()
                }}
              >
                {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <>Finalizar compra <ArrowRight className="w-4 h-4" /></>}
              </ShinyCta>
              <p className="text-[11px] text-zinc-500 text-center">
                Ao continuar, declaro que concordo que a RIVO processa este pedido em nome do vendedor e nao e
                responsavel pelo conteudo do produto. A encomenda so e aprovada depois de o vendedor confirmar o pagamento.
              </p>
            </div>
          </div>
        ) : (
          /* Payment step: entity + reference + proof upload */
          <div className="space-y-6">
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-semibold font-manrope text-white text-lg">Encomenda #{order.number} registada</h2>
                <span className="text-xs text-zinc-500">{providerLabel(order.provider)}</span>
              </div>
              <div className="rounded-lg bg-black border border-[#ef233c]/40 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-widest text-zinc-500">Entidade</p>
                    <p className="text-2xl font-bold font-manrope text-white tracking-[0.2em]">{order.entity}</p>
                  </div>
                  <Button variant="ghost" size="sm" className="text-zinc-400 hover:text-white" onClick={() => copy(order.entity, 'Entidade')}>
                    <Copy className="w-4 h-4" />
                  </Button>
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-widest text-zinc-500">Referencia</p>
                    <p className="text-2xl font-bold font-manrope text-[#ef233c] tracking-[0.2em]">{order.reference}</p>
                  </div>
                  <Button variant="ghost" size="sm" className="text-zinc-400 hover:text-white" onClick={() => copy(order.reference, 'Referencia')}>
                    <Copy className="w-4 h-4" />
                  </Button>
                </div>
                <div className="border-t border-white/10 pt-3 flex items-center justify-between">
                  <span className="text-sm text-zinc-300">Confirma o valor a pagar:</span>
                  <span className="text-xl font-bold font-manrope text-white">{kz(order.totalKz)}</span>
                </div>
              </div>
              <ol className="mt-4 space-y-2 text-sm text-zinc-400 list-decimal list-inside">
                <li>Introduz a entidade e a referencia apresentadas acima no ATM ou na app.</li>
                <li>Finaliza o pagamento e guarda o comprovativo (captura de ecran ou PDF).</li>
                <li>Envia o comprovativo abaixo. O vendedor confirma e o produto fica disponivel.</li>
              </ol>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 space-y-4">
              <h3 className="font-semibold font-manrope text-white flex items-center gap-2">
                <FileUp className="w-4 h-4 text-[#ef233c]" /> Enviar comprovativo de pagamento
              </h3>
              <label className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-white/20 p-8 cursor-pointer hover:border-[#ef233c] transition-colors text-center">
                <UploadCloud className="w-8 h-8 text-[#ef233c]" />
                <span className="text-sm text-zinc-300 font-medium">Toca para escolher o print do pagamento ou PDF, ate 10 MB</span>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) void sendProof(f)
                  }}
                />
                {sendingProof && (
                  <span className="text-xs text-zinc-500 flex items-center gap-2">
                    <Loader2 className="w-3 h-3 animate-spin" /> A enviar comprovativo...
                  </span>
                )}
              </label>
            </div>

            <p className="text-xs text-zinc-600 text-center">
              O envio do comprovativo, por si so, nao confirma a compra. A encomenda so e aprovada depois de o
              vendedor verificar o pagamento.
            </p>
          </div>
        )}
      </main>

      <ExitOfferDialog open={exitShown && !order} onOpenChange={setExitShown} onAccept={acceptExit} />
      <AppFooter />
    </div>
  )
}

type OrderStatus = {
  order: {
    id: string
    number: number
    status: string
    provider: string
    entity: string
    reference: string
    totalKz: number
    proofName: string | null
    rejectReason: string | null
    createdAt: string
    buyerName: string
  }
  product: { title: string; coverUrl: string | null }
  sellerName: string
}

type DeliveryData = {
  productTitle: string
  fileName: string | null
  fileUrl: string | null
  deliveryLink: string | null
}

export function OrderStatusView({ orderId, onHome }: { orderId: string; onHome: () => void }) {
  const [status, setStatus] = useState<OrderStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [delivery, setDelivery] = useState<DeliveryData | null>(null)
  const [deliveryMessage, setDeliveryMessage] = useState<string | null>(null)
  const [deliveryChecked, setDeliveryChecked] = useState(false)

  const load = useCallback(async () => {
    try {
      const data = await apiGet<OrderStatus>(`/api/checkout/${orderId}`)
      setStatus(data)
      if (data.order.status === 'APPROVED') {
        const res = await apiGet<{ ok: boolean; delivery: DeliveryData | null; message?: string }>(
          `/api/checkout/${orderId}/delivery`,
        )
        setDelivery(res.delivery)
        setDeliveryMessage(res.message ?? null)
      }
      setDeliveryChecked(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [orderId])

  useEffect(() => {
    const t0 = setTimeout(() => void load(), 0)
    const t = setInterval(() => void load(), 15000)
    return () => {
      clearTimeout(t0)
      clearInterval(t)
    }
  }, [load])

  const steps = [
    { id: 'PENDING', label: 'Encomenda registada' },
    { id: 'PROOF_SENT', label: 'Comprovativo em analise' },
    { id: 'APPROVED', label: 'Pagamento aprovado' },
  ]
  const activeStep = status
    ? status.order.status === 'REJECTED'
      ? -1
      : steps.findIndex((s) => s.id === status.order.status)
    : 0

  return (
    <div className="min-h-screen flex flex-col relative z-10">
      <RivoBackground dim />
      <header className="sticky top-0 z-40 px-4 pt-4">
        <div className="max-w-2xl mx-auto flex items-center justify-between bg-black/60 backdrop-blur-xl border border-white/10 rounded-full px-5 py-2.5">
          <button onClick={onHome} className="flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors">
            <ArrowLeft className="w-4 h-4" /> Inicio
          </button>
          <Logo size="sm" />
          <span className="text-[11px] text-zinc-500">Estado da encomenda</span>
        </div>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 py-8">
        {error ? (
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-10 text-center">
            <p className="text-zinc-300">{error}</p>
            <Button variant="outline" className="mt-4 border-white/10 bg-white/5 text-white" onClick={onHome}>
              Voltar
            </Button>
          </div>
        ) : !status ? (
          <div className="flex items-center justify-center py-24 text-zinc-500">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : (
          <div className="space-y-6">
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-widest text-zinc-500 mb-1">Encomenda #{status.order.number}</p>
                  <h1 className="text-xl font-bold font-manrope text-white">{status.product.title}</h1>
                  <p className="text-sm text-zinc-400 mt-1">
                    por {status.sellerName} &middot; {fmtDateTime(status.order.createdAt)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs uppercase tracking-widest text-zinc-500 mb-1">Total</p>
                  <p className="text-xl font-bold font-manrope text-white">{kz(status.order.totalKz)}</p>
                </div>
              </div>

              <div className="mt-6 space-y-1">
                {status.order.status === 'REJECTED' ? (
                  <div className="rounded-lg border border-red-900 bg-red-950/40 p-4 text-sm text-red-200">
                    <p className="font-semibold mb-1">Pagamento nao confirmado.</p>
                    <p>{status.order.rejectReason ?? 'Contacta o vendedor.'}</p>
                  </div>
                ) : (
                  steps.map((s, i) => {
                    const done = i <= activeStep
                    const current = i === activeStep
                    return (
                      <div key={s.id} className="flex items-center gap-3">
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center border ${
                            done ? 'bg-[#ef233c] border-[#ef233c] text-white' : 'border-white/20 text-zinc-600'
                          }`}
                        >
                          {done ? <Check className="w-3.5 h-3.5" /> : <span className="text-[10px]">{i + 1}</span>}
                        </span>
                        <span className={`text-sm ${current ? 'text-white font-semibold font-manrope' : done ? 'text-zinc-300' : 'text-zinc-600'}`}>
                          {s.label}
                          {current && status.order.status === 'PENDING' && ' — falta enviar o comprovativo'}
                          {current && status.order.status === 'PROOF_SENT' && ' — a verificar o pagamento'}
                        </span>
                      </div>
                    )
                  })
                )}
              </div>
            </div>

            {status.order.status === 'PENDING' && (
              <div className="rounded-xl border border-[#ef233c]/40 bg-[#ef233c]/[0.06] p-6 text-sm text-zinc-300 space-y-2">
                <p className="font-semibold text-white font-manrope">Falta o comprovativo</p>
                <p>
                  Paga {kz(status.order.totalKz)} com a entidade <strong className="text-white">{status.order.entity}</strong> e
                  referencia <strong className="text-[#ef233c]">{status.order.reference}</strong>, depois envia o
                  comprovativo no link de pagamento original.
                </p>
              </div>
            )}

            {status.order.status === 'PROOF_SENT' && (
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 text-sm text-zinc-300">
                <p className="flex items-center gap-2 font-semibold text-white font-manrope">
                  <BadgeCheck className="w-4 h-4 text-[#ef233c]" /> Comprovativo enviado! A verificar o pagamento
                </p>
                <p className="mt-2 text-zinc-400">
                  O comprovativo aguarda validacao do vendedor. Guarda esta pagina: depois da aprovacao, o teu produto
                  fica disponivel aqui.
                </p>
                {status.order.proofName && <p className="mt-2 text-xs text-zinc-600">Ficheiro: {status.order.proofName}</p>}
              </div>
            )}

            {status.order.status === 'APPROVED' && deliveryChecked && (
              <div className="rounded-xl border border-[#ef233c]/40 bg-[#ef233c]/[0.06] p-6">
                <p className="flex items-center gap-2 font-semibold text-white font-manrope mb-4">
                  <BadgeCheck className="w-5 h-5 text-[#ef233c]" /> Pagamento aprovado! O teu produto ja esta disponivel.
                </p>
                {delivery?.fileUrl && (
                  <a
                    href={delivery.fileUrl}
                    download={delivery.fileName ?? 'produto'}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#ef233c] hover:bg-red-700 text-white px-5 py-3 text-sm font-bold uppercase tracking-wider font-manrope transition-colors"
                  >
                    <Download className="w-4 h-4" /> Descarregar {delivery.fileName ?? 'produto'}
                  </a>
                )}
                {delivery?.deliveryLink && (
                  <a
                    href={delivery.deliveryLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/10 text-white px-5 py-3 text-sm font-bold uppercase tracking-wider font-manrope transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" /> Aceder ao produto
                  </a>
                )}
                {!delivery && (
                  <p className="text-sm text-zinc-400">
                    {deliveryMessage ??
                      'Pagamento aprovado. O vendedor ainda nao associou um ficheiro ou link a este produto.'}
                  </p>
                )}
              </div>
            )}

            <p className="text-[11px] text-zinc-600 text-center">Esta pagina actualiza automaticamente a cada 15 segundos.</p>
          </div>
        )}
      </main>
      <AppFooter />
    </div>
  )
}
