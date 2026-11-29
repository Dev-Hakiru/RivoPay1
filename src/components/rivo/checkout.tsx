'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Banknote,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
  Timer,
  Trash2,
  UploadCloud,
} from 'lucide-react'
import { Logo, RivoBackground, AppFooter, ExitOfferDialog, ShinyCta } from '@/components/rivo/chrome'
import {
  apiGet,
  apiSend,
  fileToDataUrl,
  imageToNormalizedDataUrl,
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
  { id: 'PAYPAY', label: 'PayPay', hint: 'Referencia no ATM ou app' },
  { id: 'EKWANZA', label: 'E-Kwanza', hint: 'Pagamento por referencia' },
  { id: 'MULTICAIXA', label: 'Multicaixa Express', hint: 'Paga pelo app oficial' },
]

const PROVIDER_STEPS: Record<Provider, string[]> = {
  PAYPAY: [
    'Abre a app PayPay (ou disca *770# no teu telefone).',
    'Escolhe a opcao "Pagamentos por Referencia".',
    'Introduz a entidade e a referencia apresentadas acima.',
    'Confirma o valor e finaliza o pagamento. Guarda o comprovativo.',
  ],
  EKWANZA: [
    'Abre a app E-Kwanza e entra na tua conta.',
    'Escolhe "Pagamentos" e depois "Pagamento por Referencia".',
    'Introduz a entidade, a referencia e confirma o valor.',
    'Finaliza e guarda a captura do comprovativo.',
  ],
  MULTICAIXA: [
    'Abre o app Multicaixa Express no teu telefone.',
    'Escolhe "Pagamentos" e depois "Por Referencia".',
    'Introduz a entidade, a referencia e o valor indicado.',
    'Confirma com o teu PIN e guarda o comprovativo.',
  ],
}

type FbqFn = (...args: unknown[]) => void

function injectPixel(pixelId: string) {
  if (typeof window === 'undefined') return
  const w = window as unknown as { fbq?: FbqFn; _fbq?: unknown }
  if (!w.fbq) {
    const script = document.createElement('script')
    script.async = true
    script.src = 'https://connect.facebook.net/en_US/fbevents.js'
    document.head.appendChild(script)
    const queue: unknown[][] = []
    const stub = function (...args: unknown[]) {
      if (args[0] === 'init' && typeof args[1] === 'string') return
      queue.push(args)
    } as unknown as FbqFn
    stub.queue = queue
    stub.loaded = true
    stub.version = '2.0'
    w.fbq = stub
    w._fbq = stub
  }
  try {
    w.fbq?.('init', pixelId)
    w.fbq?.('track', 'PageView')
  } catch {
    // pixel is best-effort; checkout must never break
  }
}

function injectUtmify() {
  if (typeof window === 'undefined') return
  if (document.querySelector('script[data-rivo-utmify]')) return
  const script = document.createElement('script')
  script.async = true
  script.src = 'https://cdn.utmify.com.br/scripts/utmscript.js'
  script.setAttribute('data-rivo-utmify', '1')
  document.head.appendChild(script)
}

function fireFbq(event: string, params?: Record<string, unknown>, eventId?: string) {
  const w = window as unknown as { fbq?: FbqFn }
  try {
    if (eventId) w.fbq?.('track', event, params ?? {}, { eventID: eventId })
    else w.fbq?.('track', event, params ?? {})
  } catch {
    // ignore
  }
}

function useCountdown(minutes: number, resetKey: unknown) {
  const [secondsLeft, setSecondsLeft] = useState(minutes * 60)
  useEffect(() => {
    const t0 = setTimeout(() => setSecondsLeft(minutes * 60), 0)
    const t = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000)
    return () => {
      clearTimeout(t0)
      clearInterval(t)
    }
  }, [minutes, resetKey])
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0')
  const ss = String(secondsLeft % 60).padStart(2, '0')
  return { label: `${mm}:${ss}`, expired: secondsLeft === 0 }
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
  const [proofPreview, setProofPreview] = useState<{ dataUrl: string; name: string; isImage: boolean } | null>(null)
  const [sendingProof, setSendingProof] = useState(false)
  const [proofSent, setProofSent] = useState(false)
  const utmRef = useRef<Record<string, string>>({})

  const countdownMinutes = product?.countdownEnabled ? Math.min(180, Math.max(3, product.countdownMinutes ?? 15)) : 15
  const stage1 = useCountdown(countdownMinutes, product?.id ?? null)
  const stage2 = useCountdown(countdownMinutes, order?.id ?? null)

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
    apiGet<{ product: CheckoutProduct; bumps: PublicBump[]; pixelId: string | null; utmifyActive: boolean }>(
      `/api/products/${productId}`,
    )
      .then((data) => {
        if (!alive) return
        setProduct(data.product)
        setBumps(data.bumps)
        setPixelId(data.pixelId)
        if (data.pixelId) injectPixel(data.pixelId)
        if (data.utmifyActive) injectUtmify()
        fireFbq('ViewContent', { content_name: data.product.title })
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
      fireFbq('InitiateCheckout', { value: res.order.totalKz, currency: 'AOA' }, `checkout-${res.order.id}`)
    } catch (e) {
      toast({ title: 'Nao foi possivel registar a encomenda', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setCreating(false)
    }
  }

  async function pickProof(file: File) {
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: 'O comprovativo nao pode exceder 10 MB', variant: 'destructive' })
      return
    }
    try {
      const isImage = file.type.startsWith('image/')
      const dataUrl = isImage ? await imageToNormalizedDataUrl(file) : await fileToDataUrl(file)
      setProofPreview({ dataUrl, name: file.name, isImage })
    } catch {
      toast({ title: 'Nao foi possivel ler o ficheiro', variant: 'destructive' })
    }
  }

  async function sendProof() {
    if (!order || !proofPreview) return
    setSendingProof(true)
    try {
      await apiSend(`/api/checkout/${order.id}`, 'PATCH', { proofName: proofPreview.name, proofUrl: proofPreview.dataUrl })
      fireFbq('Purchase', { value: order.totalKz, currency: 'AOA' }, `order-${order.id}`)
      setProofSent(true)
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

  function goToStatus() {
    const id = order?.id
    if (id) window.location.assign(`/o/${id}`)
    else onHome()
  }

  const stepperStep = proofSent ? 3 : order ? 2 : 1
  const stepper = (
    <div className="flex items-center gap-2" aria-label="Progresso do checkout">
      {['Dados', 'Pagamento', 'Comprovativo'].map((label, i) => {
        const n = i + 1
        const done = n < stepperStep
        const current = n === stepperStep
        return (
          <div key={label} className="flex items-center gap-2">
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold border shrink-0 ${
                current
                  ? 'bg-[#ef233c] border-[#ef233c] text-white'
                  : done
                    ? 'bg-[#ef233c]/20 border-[#ef233c]/50 text-red-200'
                    : 'border-white/15 text-zinc-600'
              }`}
            >
              {done ? <Check className="w-3 h-3" /> : n}
            </span>
            <span className={`text-[11px] whitespace-nowrap hidden sm:block ${current ? 'text-white font-semibold' : done ? 'text-zinc-300' : 'text-zinc-600'}`}>
              {label}
            </span>
            {n < 3 && <span className="w-5 h-px bg-white/10" aria-hidden="true" />}
          </div>
        )
      })}
    </div>
  )

  return (
    <div className="min-h-screen flex flex-col relative z-10">
      <RivoBackground dim />
      <header className="sticky top-0 z-40 px-4 pt-4 bg-gradient-to-b from-black/80 to-transparent">
        <div className="max-w-5xl mx-auto flex items-center justify-between bg-black/60 backdrop-blur-xl border border-white/10 rounded-full px-5 py-2.5">
          <button onClick={onHome} className="flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors">
            <ArrowLeft className="w-4 h-4" /> Catalogo
          </button>
          <Logo size="sm" />
          <span className="flex items-center gap-1.5 text-[11px] text-zinc-500">
            <Lock className="w-3 h-3" /> Checkout seguro
          </span>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-8">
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
        ) : proofSent ? (
          /* ============ STAGE 3: proof received ============ */
          <div className="max-w-2xl mx-auto space-y-5">
            <div className="flex justify-center">{stepper}</div>
            <div className="rounded-2xl border border-[#ef233c]/40 bg-[#ef233c]/[0.06] p-8 text-center">
              <CheckCircle2 className="w-12 h-12 text-[#ef233c] mx-auto mb-4" />
              <h1 className="text-2xl font-bold font-manrope text-white">Comprovativo enviado!</h1>
              <p className="text-sm text-zinc-300 mt-2">
                Encomenda <strong className="text-white">#{order?.number}</strong> registada com o comprovativo. O vendedor vai
                analisar o pagamento e o produto fica disponivel automaticamente apos a aprovacao.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center mt-6">
                <Button className="bg-[#ef233c] hover:bg-red-700 text-white" onClick={goToStatus}>
                  Ver estado da encomenda <ArrowRight className="w-4 h-4 ml-1" />
                </Button>
                <Button variant="outline" className="border-white/10 bg-white/5 text-white" onClick={onHome}>
                  Voltar ao catalogo
                </Button>
              </div>
            </div>
            <p className="text-xs text-zinc-600 text-center">
              Guarda esta pagina: o estado da encomenda actualiza automaticamente apos a verificacao.
            </p>
          </div>
        ) : order ? (
          /* ============ STAGE 2: reference + proof upload ============ */
          <div className="max-w-2xl mx-auto space-y-5">
            <div className="flex justify-center">{stepper}</div>
            {product.countdownEnabled && (
              <div className={`rounded-xl border p-4 flex items-center justify-between gap-3 ${stage2.expired ? 'border-red-900 bg-red-950/40' : 'border-[#ef233c]/50 bg-[#ef233c]/10'}`}>
                <div className="flex items-center gap-3">
                  <Timer className={`w-5 h-5 ${stage2.expired ? 'text-red-400' : 'text-[#ef233c]'}`} />
                  <div>
                    <p className="text-sm font-semibold text-white font-manrope">
                      {stage2.expired ? 'Referencia expirada' : 'Completa o pagamento'}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {stage2.expired ? 'Cria uma nova encomenda para gerar uma referencia valida.' : 'A referencia fica reservada para o teu nome durante o tempo abaixo.'}
                    </p>
                  </div>
                </div>
                <span className={`text-2xl font-bold font-manrope tracking-widest ${stage2.expired ? 'text-red-400' : 'text-white'}`}>{stage2.label}</span>
              </div>
            )}

            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-semibold font-manrope text-white text-lg">Encomenda #{order.number}</h2>
                <span className="text-xs text-zinc-500">{providerLabel(order.provider)}</span>
              </div>
              <div className="rounded-xl bg-black border border-[#ef233c]/40 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-widest text-zinc-500">Entidade</p>
                    <p className="text-3xl font-bold font-manrope text-white tracking-[0.25em]">{order.entity}</p>
                  </div>
                  <Button variant="ghost" size="sm" className="text-zinc-400 hover:text-white" onClick={() => copy(order.entity, 'Entidade')}>
                    <Copy className="w-4 h-4" />
                  </Button>
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-widest text-zinc-500">Referencia</p>
                    <p className="text-3xl font-bold font-manrope text-[#ef233c] tracking-[0.25em]">{order.reference}</p>
                  </div>
                  <Button variant="ghost" size="sm" className="text-zinc-400 hover:text-white" onClick={() => copy(order.reference, 'Referencia')}>
                    <Copy className="w-4 h-4" />
                  </Button>
                </div>
                <div className="border-t border-white/10 pt-3 flex items-center justify-between">
                  <span className="text-sm text-zinc-300">Valor exacto a pagar:</span>
                  <span className="text-2xl font-bold font-manrope text-white">{kz(order.totalKz)}</span>
                </div>
              </div>

              <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.02] p-4">
                <p className="text-xs uppercase tracking-widest text-zinc-500 mb-3 font-manrope">
                  Como pagar no {providerLabel(order.provider)}
                </p>
                <ol className="space-y-2 text-sm text-zinc-300 list-decimal list-inside">
                  {PROVIDER_STEPS[order.provider as Provider].map((s, i) => (
                    <li key={i} className={i === 2 ? 'text-white font-medium' : ''}>{s}</li>
                  ))}
                </ol>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 space-y-4">
              <h3 className="font-semibold font-manrope text-white flex items-center gap-2">
                <FileUp className="w-4 h-4 text-[#ef233c]" /> Enviar comprovativo de pagamento
              </h3>
              {!proofPreview ? (
                <label className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 p-10 cursor-pointer hover:border-[#ef233c] transition-colors text-center">
                  <UploadCloud className="w-9 h-9 text-[#ef233c]" />
                  <span className="text-sm text-zinc-300 font-medium">Captura de ecran ou PDF do pagamento, ate 10 MB</span>
                  <span className="text-xs text-zinc-600">Toca para escolher o ficheiro</span>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) void pickProof(f)
                    }}
                  />
                </label>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-xl border border-white/10 bg-black/40 p-3">
                    {proofPreview.isImage ? (
                      <img src={proofPreview.dataUrl} alt="Pre-visualizacao do comprovativo" className="max-h-64 mx-auto rounded-lg" />
                    ) : (
                      <p className="flex items-center gap-2 text-sm text-zinc-300 py-4 justify-center">
                        <FileUp className="w-4 h-4 text-[#ef233c]" /> {proofPreview.name}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button
                      className="flex-1 bg-[#ef233c] hover:bg-red-700 text-white"
                      disabled={sendingProof}
                      onClick={() => void sendProof()}
                    >
                      {sendingProof ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4 mr-1" />}
                      Confirmar e enviar comprovativo
                    </Button>
                    <Button
                      variant="outline"
                      className="border-white/15 bg-white/5 text-zinc-300"
                      disabled={sendingProof}
                      onClick={() => setProofPreview(null)}
                      aria-label="Remover comprovativo"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              )}
              <p className="text-[11px] text-zinc-600">
                O envio do comprovativo, por si so, nao confirma a compra. A encomenda so e aprovada depois de o vendedor
                verificar o pagamento no extrato.
              </p>
            </div>
          </div>
        ) : (
          /* ============ STAGE 1: buyer form + payment method ============ */
          <div className="space-y-6">
            <div className="flex justify-center">{stepper}</div>
            {product.countdownEnabled && (
              <div className={`rounded-xl border p-4 flex items-center justify-between gap-3 ${stage1.expired ? 'border-red-900 bg-red-950/40' : 'border-[#ef233c]/50 bg-[#ef233c]/10'}`}>
                <div className="flex items-center gap-3">
                  <Timer className={`w-5 h-5 ${stage1.expired ? 'text-red-400' : 'text-[#ef233c]'}`} />
                  <p className="text-sm font-semibold text-white font-manrope">
                    {stage1.expired ? 'A oferta desta pagina pode terminar a qualquer momento' : 'A tua vaga/stock esta reservado por tempo limitado'}
                  </p>
                </div>
                <span className={`text-2xl font-bold font-manrope tracking-widest ${stage1.expired ? 'text-red-400' : 'text-white'}`}>{stage1.label}</span>
              </div>
            )}

            {product.bannerUrl && (
              <img src={product.bannerUrl} alt={`Banner de ${product.title}`} className="w-full rounded-2xl border border-white/10 object-cover max-h-52" />
            )}

            <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 items-start">
              {/* Left: product + form */}
              <div className="space-y-5 min-w-0">
                <div className="flex flex-col sm:flex-row gap-5">
                  {product.coverUrl && product.coverUrl.startsWith('data:image') ? (
                    <img src={product.coverUrl} alt={`Capa de ${product.title}`} className="w-full sm:w-40 h-40 rounded-xl border border-white/10 object-cover" />
                  ) : null}
                  <div className="flex-1">
                    <p className="text-xs uppercase tracking-widest text-[#ef233c] font-bold font-manrope mb-1">
                      {product.category} &middot; por {product.sellerName}
                    </p>
                    <h1 className="text-2xl sm:text-3xl font-bold font-manrope text-white">
                      {product.checkoutHeadline || product.headline || product.title}
                    </h1>
                    {product.checkoutSubtext && (
                      <p className="text-sm text-zinc-300 mt-1 font-medium">{product.checkoutSubtext}</p>
                    )}
                    <p className="text-sm text-zinc-400 mt-2 whitespace-pre-line line-clamp-6">{product.description}</p>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 space-y-4">
                  <h2 className="font-semibold font-manrope text-white">Os teus dados</h2>
                  <div className="space-y-1.5">
                    <Label htmlFor="co-name">Nome completo</Label>
                    <Input
                      id="co-name"
                      className="bg-white/5 border-white/10"
                      value={buyer.name}
                      onChange={(e) => setBuyer({ ...buyer, name: e.target.value })}
                      placeholder="Ex.: Joao Silva"
                      autoComplete="name"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="co-email">Email</Label>
                      <Input
                        id="co-email"
                        type="email"
                        className="bg-white/5 border-white/10"
                        value={buyer.email}
                        onChange={(e) => setBuyer({ ...buyer, email: e.target.value })}
                        placeholder="tu@email.com"
                        autoComplete="email"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="co-phone">Telefone / WhatsApp</Label>
                      <Input
                        id="co-phone"
                        type="tel"
                        className="bg-white/5 border-white/10"
                        value={buyer.phone}
                        onChange={(e) => setBuyer({ ...buyer, phone: e.target.value })}
                        placeholder="+244 9XX XXX XXX"
                        autoComplete="tel"
                      />
                    </div>
                  </div>
                </div>

                {product.showBumps !== false && bumps.length > 0 && (
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 space-y-3">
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

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 space-y-3">
                  <h2 className="font-semibold font-manrope text-white">Metodo de pagamento</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {PROVIDERS.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => setProvider(p.id)}
                        className={`rounded-xl border p-4 text-left transition-all ${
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

                <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 flex flex-wrap items-center justify-between gap-3">
                  {product.badgeText ? (
                    <span className="flex items-center gap-2 text-xs text-zinc-300">
                      <BadgeCheck className="w-4 h-4 text-[#ef233c]" /> {product.badgeText}
                    </span>
                  ) : (
                    <span className="flex items-center gap-2 text-xs text-zinc-300">
                      <ShieldCheck className="w-4 h-4 text-[#ef233c]" /> Compra protegida pela RIVO
                    </span>
                  )}
                  {product.guaranteeText && (
                    <span className="flex items-center gap-2 text-xs text-zinc-300">
                      <CheckCircle2 className="w-4 h-4 text-[#ef233c]" /> {product.guaranteeText}
                    </span>
                  )}
                </div>
              </div>

              {/* Right: sticky order summary (KuboPay style) */}
              <aside className="lg:sticky lg:top-24 space-y-4">
                <div className="rounded-2xl border border-[#ef233c]/40 bg-[#ef233c]/[0.06] p-6 space-y-4">
                  <h2 className="font-semibold font-manrope text-white">Resumo do pedido</h2>
                  {product.coverUrl && product.coverUrl.startsWith('data:image') ? (
                    <img src={product.coverUrl} alt={`Capa de ${product.title}`} className="w-full h-32 object-cover rounded-xl border border-white/10" />
                  ) : null}
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between text-zinc-300">
                      <span className="truncate pr-2">{product.title}</span>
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
                          <span className="truncate pr-2">Bump: {b.title}</span>
                          <span>{kz(b.priceKz)}</span>
                        </div>
                      ))}
                    <div className="border-t border-white/10 pt-3 flex justify-between text-white font-bold font-manrope text-lg">
                      <span>Total</span>
                      <span>{kz(totalKz)}</span>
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
                    {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <>Gerar referencia <ArrowRight className="w-4 h-4" /></>}
                  </ShinyCta>
                  <p className="text-[10px] text-zinc-500 leading-relaxed">
                    Ao continuar, declaro que concordo que a RIVO processa este pedido em nome do vendedor e nao e
                    responsavel pelo conteudo do produto. A encomenda so e aprovada depois de o vendedor confirmar o
                    pagamento.
                  </p>
                </div>
              </aside>
            </div>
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
