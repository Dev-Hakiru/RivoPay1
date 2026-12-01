'use client'

// Checkout público do RIVO — cópia 1:1 do checkout da KuboPay (kubopay.online):
// cartão único max-w-xl sobre fundo claro (slate-50), faixa escura "Pagamento por
// referência", "Seus Dados" com telefone +244 fixo, order bumps tracejados, botão
// grande de referência, painel Entidade/Referência, "Como pagar" numerado, zona de
// envio do comprovativo (verde) com data do pagamento e oferta de saída (50% OFF).
// Identidade RIVO: vermelho #ef233c (em vez do violeta da KuboPay) + font-manrope.

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  Lock,
  Loader2,
  Package,
  Smartphone,
  Timer,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react'
import {
  apiGet,
  apiSend,
  fileToDataUrl,
  imageToNormalizedDataUrl,
  type CheckoutProduct,
  type PublicBump,
  type CreatedOrder,
} from '@/components/rivo/api'
import { kz, fmtDateTime } from '@/lib/rivo'
import { useToast } from '@/hooks/use-toast'

type Provider = 'PAYPAY' | 'EKWANZA'

const PROVIDERS: Array<{ id: Provider; label: string; entity: string; hint: string }> = [
  { id: 'PAYPAY', label: 'PayPay', entity: '10116', hint: 'Multicaixa Express ou ATM' },
  { id: 'EKWANZA', label: 'E-Kwanza', entity: '525', hint: 'App E-Kwanza ou ATM' },
]

// Estilo dos inputs (igual ao B da KuboPay, com o vermelho RIVO no focus ring).
const INPUT =
  'h-14 w-full rounded-xl border border-slate-200 bg-white px-5 text-base text-slate-900 outline-none placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-[#ef233c]'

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

// Logo RIVO para fundos claros (o Logo do chrome usa texto branco).
function LightLogo() {
  return (
    <div className="flex items-center gap-2">
      <div className="size-4 rounded-sm rotate-45 bg-[#ef233c] shadow-[0_0_10px_rgba(239,35,60,0.45)]" />
      <span className="text-base font-bold font-manrope tracking-tight text-slate-900">RIVO</span>
    </div>
  )
}

function CountdownBanner({
  label,
  expired,
  text,
}: {
  label: string
  expired: boolean
  text: string
}) {
  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-xl border p-4 ${
        expired ? 'border-red-300 bg-red-50' : 'border-amber-300 bg-amber-50'
      }`}
    >
      <div className="flex items-center gap-3">
        <Timer className={`size-5 shrink-0 ${expired ? 'text-red-500' : 'text-amber-600'}`} />
        <p className={`text-sm font-semibold ${expired ? 'text-red-700' : 'text-amber-900'}`}>{text}</p>
      </div>
      <span className={`text-2xl font-bold tracking-widest ${expired ? 'text-red-500' : 'text-amber-900'}`}>{label}</span>
    </div>
  )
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
  const [exitClosed, setExitClosed] = useState(false)
  const [provider, setProvider] = useState<Provider>('PAYPAY')
  const [creating, setCreating] = useState(false)
  const [order, setOrder] = useState<CreatedOrder | null>(null)
  const [proofPreview, setProofPreview] = useState<{ dataUrl: string; name: string; isImage: boolean } | null>(null)
  const [sendingProof, setSendingProof] = useState(false)
  const [proofSent, setProofSent] = useState(false)
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10))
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

  // Exit-intent (copia da KuboPay): cursor sai pelo topo OU tecla "voltar"
  // antes de existir encomenda. Um estado guard no historico segura a saida
  // para conseguir mostrar a oferta de 50%; "Nao, obrigado" consome o guard.
  useEffect(() => {
    if (!product || order || exitShown || exitClosed) return
    let fired = false
    const fire = () => {
      if (fired) return
      fired = true
      setExitShown(true)
    }
    const onLeave = (e: MouseEvent) => {
      if (e.clientY <= 0) fire()
    }
    const onPop = () => {
      fire()
      window.history.pushState({ rivoExitGuard: true }, '', window.location.href)
    }
    window.history.pushState({ rivoExitGuard: true }, '', window.location.href)
    document.addEventListener('mouseleave', onLeave)
    window.addEventListener('popstate', onPop)
    return () => {
      document.removeEventListener('mouseleave', onLeave)
      window.removeEventListener('popstate', onPop)
    }
  }, [product, order, exitShown, exitClosed])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [order?.id, proofSent])

  const baseProductKz = product
    ? product.promoPriceKz && product.promoPriceKz > 0
      ? product.promoPriceKz
      : product.priceKz
    : 0
  const productKz = exitApplied ? Math.ceil(baseProductKz * 0.5) : baseProductKz
  const bumpKz = bumps.filter((b) => selectedBumps.has(b.id)).reduce((acc, b) => acc + b.priceKz, 0)
  const totalKz = productKz + bumpKz
  const phoneDigits = buyer.phone.replace(/\D/g, '')
  const canPay = buyer.name.trim().length >= 2 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyer.email) && phoneDigits.length >= 9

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
    } finally {
      setExitShown(false)
    }
  }

  function declineExit() {
    setExitShown(false)
    setExitClosed(true)
    // consome o estado guard colocado no historico pelo exit-intent
    window.history.back()
  }

  async function createOrder() {
    if (!product || !canPay) return
    setCreating(true)
    try {
      const res = await apiSend<{ ok: boolean; order: CreatedOrder }>('/api/checkout', 'POST', {
        productId: product.id,
        buyerName: buyer.name,
        buyerEmail: buyer.email,
        buyerPhone: `+244 ${phoneDigits}`,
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
      toast({ title: 'O comprovativo não pode exceder 10 MB', variant: 'destructive' })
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
    if (!order || !proofPreview) {
      toast({ title: 'Escolhe um comprovativo antes de continuar.', variant: 'destructive' })
      return
    }
    setSendingProof(true)
    try {
      await apiSend(`/api/checkout/${order.id}`, 'PATCH', {
        proofName: proofPreview.name,
        proofUrl: proofPreview.dataUrl,
        paymentDate,
      })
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

  if (loading) {
    return (
      <main className="min-h-screen bg-white px-5 py-16 text-center text-slate-500 [color-scheme:light]">
        <Loader2 className="mx-auto size-6 animate-spin text-slate-400" />
        <p className="mt-3 text-sm">A carregar…</p>
      </main>
    )
  }

  if (loadError || !product) {
    return (
      <main className="min-h-screen bg-white px-5 py-24 text-center text-slate-900 [color-scheme:light]">
        <h1 className="text-3xl font-bold font-manrope">Produto não encontrado</h1>
        <p className="mt-3 text-slate-500">{loadError ?? 'Este produto não está disponível ou o link já não é válido.'}</p>
        <button
          type="button"
          onClick={onHome}
          className="mt-8 inline-flex h-11 items-center rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800"
        >
          Voltar ao catálogo
        </button>
      </main>
    )
  }

  const providerMeta = PROVIDERS.find((p) => p.id === (order?.provider as Provider | undefined)) ?? PROVIDERS[0]
  const providerName = providerMeta.label
  const paySteps = order
    ? [
        `Abre a aplicação ${providerName} ou o Multicaixa Express / ATM.`,
        'Escolhe Pagamentos → Pagamento por referência.',
        'Introduz a entidade e a referência apresentadas acima.',
        `Confirma o valor a pagar: ${kz(order.totalKz)}.`,
        'Finaliza o pagamento e guarda o comprovativo (captura de ecrã ou PDF).',
        'Volta a esta página e envia o comprovativo na área abaixo.',
      ]
    : []

  return (
    <main className="min-h-screen bg-slate-50 px-3 py-5 text-slate-900 [color-scheme:light] sm:py-10">
      <div className="mx-auto max-w-xl">
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          {product.bannerUrl && (
            <img src={product.bannerUrl} alt={`Banner de ${product.title}`} className="block max-h-56 w-full object-cover" />
          )}

          <div className="flex items-center justify-center gap-2 bg-slate-900 py-3 text-base font-bold text-white">
            <Lock className="size-5" /> Pagamento por referência
          </div>

          <div className="p-5 sm:p-7">
            {/* Cabeçalho do produto (copia da KuboPay) */}
            <div className="flex gap-4 border-b border-slate-200 pb-6">
              {product.coverUrl ? (
                <img
                  src={product.coverUrl}
                  alt={`Capa de ${product.title}`}
                  className="size-24 shrink-0 rounded-xl object-cover shadow-md sm:size-28"
                />
              ) : (
                <div className="grid size-24 shrink-0 place-items-center rounded-xl bg-slate-100 sm:size-28">
                  <Package className="size-8 text-slate-400" />
                </div>
              )}
              <div className="min-w-0">
                <h1 className="text-xl font-bold leading-tight font-manrope sm:text-2xl">{product.title}</h1>
                {product.description && <p className="mt-1 line-clamp-2 text-sm text-slate-500">{product.description}</p>}
                <p className="mt-3 text-2xl font-bold text-[#ef233c]">
                  {kz(productKz)}
                  {exitApplied && <span className="ml-2 text-xs font-semibold text-emerald-700">50% OFF</span>}
                </p>
                {exitApplied && <p className="text-xs text-slate-500 line-through">{kz(baseProductKz)}</p>}
              </div>
            </div>

            {proofSent ? (
              /* ===== ETAPA 3: comprovativo recebido ===== */
              <div className="space-y-5 pt-6 text-center">
                <p className="rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800">
                  Comprovativo enviado com sucesso.
                </p>
                <CheckCircle2 className="mx-auto size-12 text-emerald-600" />
                <h2 className="text-2xl font-bold font-manrope">Recebemos a tua encomenda</h2>
                <p className="text-sm text-slate-500">
                  Encomenda{' '}
                  <span className="font-mono font-semibold text-slate-900">#{order?.number}</span> registada com o
                  comprovativo. O vendedor vai analisar o pagamento e o produto fica disponível automaticamente após a
                  aprovação.
                </p>
                <button
                  type="button"
                  onClick={goToStatus}
                  className="h-12 w-full rounded-xl bg-slate-900 font-semibold text-white hover:bg-slate-800"
                >
                  Ver estado da encomenda
                </button>
              </div>
            ) : order ? (
              /* ===== ETAPA 2: referencia + envio do comprovativo ===== */
              <div className="space-y-6 pt-6">
                <div className="flex items-end justify-between">
                  <p className="text-sm text-slate-500">
                    Encomenda <span className="font-mono font-semibold text-slate-900">#{order.number}</span>
                  </p>
                  <p className="text-2xl font-bold text-[#ef233c]">{kz(order.totalKz)}</p>
                </div>

                {product.countdownEnabled && (
                  <CountdownBanner
                    label={stage2.label}
                    expired={stage2.expired}
                    text={
                      stage2.expired
                        ? 'Referência expirada — cria uma nova encomenda para gerar outra válida.'
                        : 'Completa o pagamento dentro do tempo abaixo.'
                    }
                  />
                )}

                {/* Painel Entidade / Referência (copia da KuboPay, violeta -> RIVO) */}
                <div className="grid grid-cols-2 gap-3 rounded-2xl bg-[#ef233c]/[0.06] p-5">
                  <div>
                    <span className="text-xs text-slate-500">Entidade</span>
                    <div className="mt-1 flex items-center gap-2">
                      <p className="break-all font-mono text-2xl font-bold">{order.entity}</p>
                      <button
                        type="button"
                        aria-label="Copiar entidade"
                        onClick={() => copy(order.entity, 'Entidade')}
                        className="text-slate-400 transition-colors hover:text-slate-700"
                      >
                        <Copy className="size-4" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Referência</span>
                    <div className="mt-1 flex items-center gap-2">
                      <p className="break-all font-mono text-2xl font-bold">{order.reference}</p>
                      <button
                        type="button"
                        aria-label="Copiar referência"
                        onClick={() => copy(order.reference, 'Referência')}
                        className="text-slate-400 transition-colors hover:text-slate-700"
                      >
                        <Copy className="size-4" />
                      </button>
                    </div>
                  </div>
                  <div className="col-span-2">
                    <span className="text-xs text-slate-500">Valor</span>
                    <p className="mt-1 font-mono text-lg font-bold">{kz(order.totalKz)}</p>
                  </div>
                </div>

                {/* Como pagar (copia da KuboPay) */}
                <div>
                  <h2 className="font-semibold font-manrope">Como pagar</h2>
                  <ol className="mt-3 space-y-2.5">
                    {paySteps.map((s, i) => (
                      <li key={i} className="flex gap-3 text-sm text-slate-600">
                        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#ef233c] text-xs font-bold text-white">
                          {i + 1}
                        </span>
                        <span className="pt-0.5">{s}</span>
                      </li>
                    ))}
                  </ol>
                  {product.checkoutSubtext && (
                    <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{product.checkoutSubtext}</p>
                  )}
                </div>

                {/* Envio do comprovativo (zona verde, copia da KuboPay) */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    void sendProof()
                  }}
                  className="space-y-4"
                >
                  <label
                    htmlFor="payment-proof"
                    className="flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-emerald-500 bg-emerald-50 px-5 py-8 text-center transition-colors hover:bg-emerald-100"
                  >
                    {proofPreview ? (
                      proofPreview.isImage ? (
                        <img
                          src={proofPreview.dataUrl}
                          alt="Pré-visualização do comprovativo"
                          className="max-h-40 rounded-lg border border-emerald-200 object-contain"
                        />
                      ) : (
                        <p className="flex items-center gap-2 text-sm font-medium text-emerald-900">
                          <FileUp className="size-5" /> {proofPreview.name}
                        </p>
                      )
                    ) : (
                      <>
                        <span className="grid size-14 place-items-center rounded-full bg-emerald-600 text-white">
                          <UploadCloud className="size-7" />
                        </span>
                        <span className="text-lg font-bold text-emerald-900">Enviar comprovativo de pagamento</span>
                        <span className="text-sm text-emerald-800">
                          Toca para escolher o print do pagamento ou PDF, até 10 MB
                        </span>
                      </>
                    )}
                    <input
                      id="payment-proof"
                      type="file"
                      accept="image/*,application/pdf"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) void pickProof(f)
                      }}
                    />
                  </label>
                  {proofPreview && (
                    <button
                      type="button"
                      onClick={() => setProofPreview(null)}
                      className="mx-auto flex items-center gap-1.5 text-xs text-slate-500 underline hover:text-slate-700"
                    >
                      <Trash2 className="size-3.5" /> Remover ficheiro
                    </button>
                  )}
                  <div className="space-y-1.5">
                    <label htmlFor="payment-date" className="text-sm font-medium text-slate-700">
                      Data do pagamento
                    </label>
                    <input
                      id="payment-date"
                      type="date"
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      className={INPUT}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={sendingProof || !proofPreview}
                    className="h-14 w-full rounded-xl bg-emerald-600 text-base font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {sendingProof ? 'A enviar comprovativo…' : 'Enviar comprovativo'}
                  </button>
                </form>
              </div>
            ) : (
              /* ===== ETAPA 1: dados do comprador + order bumps + CTA ===== */
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void createOrder()
                }}
                className="space-y-4 pt-6"
              >
                {product.countdownEnabled && (
                  <CountdownBanner
                    label={stage1.label}
                    expired={stage1.expired}
                    text={
                      stage1.expired
                        ? 'A oferta desta página pode terminar a qualquer momento.'
                        : 'A tua vaga está reservada por tempo limitado.'
                    }
                  />
                )}

                <h2 className="text-xl font-bold font-manrope">Seus Dados</h2>
                <input
                  aria-label="Nome completo"
                  placeholder="Nome completo"
                  required
                  autoComplete="name"
                  value={buyer.name}
                  onChange={(e) => setBuyer({ ...buyer, name: e.target.value })}
                  className={INPUT}
                />
                <div className="flex h-14 items-center rounded-xl border border-slate-200 bg-white px-5 focus-within:ring-2 focus-within:ring-[#ef233c]">
                  <span className="mr-3 shrink-0 text-base">🇦🇴 +244</span>
                  <input
                    aria-label="Telefone"
                    type="tel"
                    required
                    inputMode="numeric"
                    autoComplete="tel-national"
                    placeholder="900 000 000"
                    className="h-full w-full bg-transparent text-base outline-none placeholder:text-slate-400"
                    value={buyer.phone}
                    onChange={(e) => setBuyer({ ...buyer, phone: e.target.value.replace(/[^0-9 ]/g, '').slice(0, 11) })}
                  />
                </div>
                <input
                  aria-label="Email"
                  placeholder="Email"
                  type="email"
                  required
                  autoComplete="email"
                  value={buyer.email}
                  onChange={(e) => setBuyer({ ...buyer, email: e.target.value })}
                  className={INPUT}
                />

                {product.showBumps !== false && bumps.length > 0 && (
                  <div className="space-y-3 pt-2">
                    <p className="font-bold">🔥 Aproveite e adicione:</p>
                    {bumps.map((b) => {
                      const sel = selectedBumps.has(b.id)
                      return (
                        <label
                          key={b.id}
                          className={`relative block cursor-pointer rounded-2xl border-2 border-dashed p-5 transition-colors ${
                            sel ? 'border-[#ef233c] bg-[#ef233c]/10' : 'border-[#ef233c]/40 bg-[#ef233c]/5'
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="sr-only"
                            checked={sel}
                            onChange={() => {
                              const next = new Set(selectedBumps)
                              if (sel) next.delete(b.id)
                              else next.add(b.id)
                              setSelectedBumps(next)
                            }}
                          />
                          <span
                            className={`absolute right-5 top-5 grid size-6 place-items-center rounded-full border-2 ${
                              sel ? 'border-[#ef233c] bg-[#ef233c] text-white' : 'border-slate-300 bg-white'
                            }`}
                          >
                            {sel && <Check className="size-4" />}
                          </span>
                          <span className="text-xs font-bold uppercase tracking-wide text-[#ef233c]">Oferta especial</span>
                          <span className="mt-3 flex gap-3">
                            <span className="min-w-0 pr-6">
                              <span className="block font-bold uppercase">{b.title}</span>
                              <span className="mt-1 block text-sm text-slate-600">
                                {b.description || 'Oferta complementar exclusiva'}
                              </span>
                              <span className="mt-2 block text-lg font-bold text-[#ef233c]">
                                + {kz(b.priceKz)}{' '}
                                <span className="text-xs font-normal text-slate-500">adicionar</span>
                              </span>
                            </span>
                          </span>
                          <span className="mt-2 block text-center text-sm text-[#ef233c]">
                            {sel ? 'Adicionado ao pedido' : 'Toque para adicionar ao pedido'}
                          </span>
                        </label>
                      )
                    })}
                  </div>
                )}

                <div className="border-t border-slate-200 pt-5">
                  <div className="flex items-center justify-between rounded-2xl bg-slate-100 px-5 py-5">
                    <span className="font-semibold">Total a pagar:</span>
                    <span className="text-2xl font-bold text-[#ef233c]">{kz(totalKz)}</span>
                  </div>
                </div>

                <p className="text-center text-slate-500">Escolha o método de pagamento</p>
                <div className="grid grid-cols-2 gap-2">
                  {PROVIDERS.map((p) => (
                    <button
                      type="button"
                      key={p.id}
                      onClick={() => setProvider(p.id)}
                      className={`rounded-lg border p-3 text-left text-sm ${
                        provider === p.id ? 'border-[#ef233c] bg-[#ef233c]/10' : 'border-slate-200'
                      }`}
                    >
                      <span className="font-semibold">{p.label}</span>
                      <span className="block text-xs text-slate-500">Entidade {p.entity}</span>
                    </button>
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={creating || !canPay}
                  className="flex w-full items-center justify-center gap-3 rounded-2xl px-5 py-4 text-left text-white transition disabled:opacity-60"
                  style={{ backgroundColor: '#ef233c' }}
                >
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/90 text-[#ef233c]">
                    <Smartphone className="size-6" />
                  </span>
                  <span>
                    <span className="block text-lg font-bold">
                      {creating ? 'A gerar referência…' : 'Pagamento por Referência'}
                    </span>
                    <span className="block text-sm text-white/80">{providerMeta.hint}</span>
                  </span>
                </button>
                {!canPay && <p className="text-center text-sm text-slate-400">Preencha os campos acima para continuar</p>}

                {(product.badgeText || product.guaranteeText) && (
                  <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-1 text-xs text-slate-500">
                    {product.badgeText && (
                      <span className="flex items-center gap-1.5">
                        <BadgeCheck className="size-3.5 text-[#ef233c]" /> {product.badgeText}
                      </span>
                    )}
                    {product.guaranteeText && (
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 className="size-3.5 text-[#ef233c]" /> {product.guaranteeText}
                      </span>
                    )}
                  </div>
                )}
              </form>
            )}

            {/* Nota legal + assinatura da plataforma (copia da KuboPay) */}
            <p className="mt-6 px-2 text-center text-sm leading-6 text-slate-500">
              Ao continuar, declaro que concordo que a RIVO processa este pedido em nome do vendedor e não é responsável
              pelo conteúdo do produto. A encomenda só é aprovada depois de o vendedor confirmar o pagamento; o envio do
              comprovativo, por si só, não confirma a compra.
            </p>
            <p className="mt-5 text-center text-xs text-slate-500">Checkout processado pela RIVO.</p>
          </div>
        </div>

        {/* Oferta de saida (copia da KuboPay) */}
        {exitShown && !order && (
          <div
            className="fixed inset-0 z-[100] grid place-items-center bg-black/65 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="exit-offer-title"
          >
            <div className="w-full max-w-md rounded-3xl bg-white p-6 text-center text-slate-900 shadow-2xl">
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Oferta especial</p>
              <h2 id="exit-offer-title" className="mt-2 text-2xl font-bold font-manrope">
                Espera! Temos uma oferta para ti.
              </h2>
              <p className="mt-3 text-sm text-slate-600">Antes de sair, aproveita 50% de desconto nesta compra.</p>
              <div className="my-5 rounded-2xl bg-emerald-50 p-4">
                <p className="text-sm text-emerald-800">Desconto exclusivo</p>
                <p className="text-4xl font-black text-emerald-700">50% OFF</p>
              </div>
              <button
                type="button"
                onClick={() => void acceptExit()}
                className="h-12 w-full rounded-xl px-4 font-bold text-white"
                style={{ backgroundColor: '#ef233c' }}
              >
                Quero aproveitar 50% de desconto
              </button>
              <button type="button" onClick={declineExit} className="mt-4 text-sm text-slate-500 underline">
                Não, obrigado. Continuar sem desconto.
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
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
    paymentDate: string | null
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
    { id: 'PROOF_SENT', label: 'Comprovativo em análise' },
    { id: 'APPROVED', label: 'Pagamento aprovado' },
  ]
  const activeStep = status
    ? status.order.status === 'REJECTED'
      ? -1
      : steps.findIndex((s) => s.id === status.order.status)
    : 0

  const headline =
    status?.order.status === 'APPROVED'
      ? 'Pagamento aprovado'
      : status?.order.status === 'REJECTED'
        ? 'Pagamento não confirmado'
        : 'Recebemos a tua encomenda'

  return (
    <main className="min-h-screen bg-slate-50 px-3 py-5 text-slate-900 [color-scheme:light] sm:py-10">
      <div className="mx-auto max-w-xl">
        <div className="mb-5 flex items-center justify-between">
          <button
            onClick={onHome}
            className="flex items-center gap-2 text-sm text-slate-500 transition-colors hover:text-slate-900"
          >
            <ArrowLeft className="size-4" /> Voltar
          </button>
          <LightLogo />
        </div>

        {error ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center shadow-sm">
            <p className="text-slate-700">{error}</p>
            <button
              type="button"
              onClick={onHome}
              className="mt-4 inline-flex h-11 items-center rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Voltar
            </button>
          </div>
        ) : !status ? (
          <div className="flex items-center justify-center py-24 text-slate-400">
            <Loader2 className="size-6 animate-spin" />
          </div>
        ) : (
          <div className="space-y-5">
            <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center justify-center gap-2 bg-slate-900 py-3 text-base font-bold text-white">
                <Lock className="size-5" /> Estado da encomenda
              </div>
              <div className="p-5 sm:p-7">
                <div className="text-center">
                  {status.order.status === 'APPROVED' ? (
                    <CheckCircle2 className="mx-auto size-12 text-emerald-600" />
                  ) : status.order.status === 'REJECTED' ? (
                    <XCircle className="mx-auto size-12 text-red-600" />
                  ) : (
                    <UploadCloud className="mx-auto size-12 text-[#ef233c]" />
                  )}
                  <h1 className="mt-5 text-3xl font-bold font-manrope">{headline}</h1>
                  <p className="mt-3 text-slate-500">
                    Número: <span className="font-mono font-semibold text-slate-900">#{status.order.number}</span>
                  </p>
                  <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
                    {status.order.status === 'APPROVED'
                      ? 'O teu produto já está disponível abaixo.'
                      : status.order.status === 'REJECTED'
                        ? status.order.rejectReason ?? 'Contacta o vendedor.'
                        : 'O comprovativo aguarda validação do vendedor. Guarda esta página: depois da aprovação, o teu produto fica disponível aqui.'}
                  </p>
                </div>

                <div className="mt-6 flex gap-4 border-b border-slate-200 pb-6">
                  {status.product.coverUrl ? (
                    <img
                      src={status.product.coverUrl}
                      alt={`Capa de ${status.product.title}`}
                      className="size-16 shrink-0 rounded-xl object-cover shadow-md"
                    />
                  ) : (
                    <div className="grid size-16 shrink-0 place-items-center rounded-xl bg-slate-100">
                      <Package className="size-6 text-slate-400" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold font-manrope">{status.product.title}</p>
                    <p className="mt-1 text-sm text-slate-500">
                      por {status.sellerName} &middot; {fmtDateTime(status.order.createdAt)}
                    </p>
                  </div>
                  <p className="shrink-0 text-xl font-bold text-[#ef233c]">{kz(status.order.totalKz)}</p>
                </div>

                {status.order.status !== 'REJECTED' && (
                  <ol className="mt-6 space-y-2.5">
                    {steps.map((s, i) => {
                      const done = i <= activeStep
                      return (
                        <li key={s.id} className="flex gap-3 text-sm text-slate-600">
                          <span
                            className={`grid size-6 shrink-0 place-items-center rounded-full ${
                              done ? 'bg-[#ef233c] text-white' : 'bg-slate-200 text-slate-500'
                            }`}
                          >
                            {done ? <Check className="size-3.5" /> : <span className="text-[10px] font-bold">{i + 1}</span>}
                          </span>
                          <span className={`pt-0.5 ${done ? 'font-medium text-slate-900' : ''}`}>
                            {s.label}
                            {status.order.status === 'PENDING' && i === 1 && ' — falta enviar o comprovativo'}
                            {status.order.status === 'PROOF_SENT' && i === 1 && ' — a verificar o pagamento'}
                          </span>
                        </li>
                      )
                    })}
                  </ol>
                )}

                {status.order.status === 'PENDING' && (
                  <div className="mt-5 rounded-xl bg-[#ef233c]/[0.06] p-4 text-sm text-slate-700">
                    <p className="font-semibold text-slate-900">Falta o comprovativo</p>
                    <p className="mt-1">
                      Paga {kz(status.order.totalKz)} com a entidade{' '}
                      <strong className="font-mono">{status.order.entity}</strong> e referência{' '}
                      <strong className="font-mono">{status.order.reference}</strong>, depois envia o comprovativo no
                      link de pagamento original.
                    </p>
                  </div>
                )}

                {status.order.status === 'PROOF_SENT' && status.order.proofName && (
                  <p className="mt-4 text-center text-xs text-slate-500">Ficheiro enviado: {status.order.proofName}</p>
                )}

                {status.order.status === 'REJECTED' && (
                  <div className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">
                    <p className="font-semibold">Pagamento não confirmado.</p>
                    {status.order.rejectReason && <p className="mt-1">{status.order.rejectReason}</p>}
                  </div>
                )}

                {status.order.status === 'APPROVED' && deliveryChecked && (
                  <div className="mt-6 space-y-3">
                    {delivery?.fileUrl && (
                      <a
                        href={delivery.fileUrl}
                        download={delivery.fileName ?? 'produto'}
                        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700"
                      >
                        <Download className="size-4" /> Descarregar {delivery.fileName ?? 'produto'}
                      </a>
                    )}
                    {delivery?.deliveryLink && (
                      <a
                        href={delivery.deliveryLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-emerald-600 text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
                      >
                        <ExternalLink className="size-4" /> Aceder ao produto
                      </a>
                    )}
                    {!delivery && (
                      <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                        {deliveryMessage ??
                          'Pagamento aprovado. O vendedor ainda não associou um ficheiro ou link a este produto — contacta-o.'}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
            <p className="text-center text-xs text-slate-500">
              Esta página actualiza automaticamente a cada 15 segundos.
            </p>
          </div>
        )}
      </div>
    </main>
  )
}
