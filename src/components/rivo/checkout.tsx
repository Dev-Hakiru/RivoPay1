'use client'

// Checkout público do RivoPay: cartão único max-w-xl sobre fundo claro (slate-50),
// faixa escura "Pagamento por referência", "Seus Dados" com telefone +244 fixo,
// order bumps tracejados, botão único grande "Pagamento por Referência", painel
// Entidade/Referência, "Como pagar" numerado e zona de envio do comprovativo (verde)
// com data do pagamento. Identidade RivoPay: vermelho #ef233c + font-manrope.
// Sem seletor de provedor (o comprador não escolhe); a entidade (PayPay 10116 /
// E-Kwanza 525) vem da configuração do produto e a referência manual é aplicada
// sem titular. Extras configuráveis pelo produtor na aba de checkout: faixa de
// countdown fixa no topo do ecrã (cores personalizáveis), pop-up de desconto na
// saída (opcional — o automático foi removido) e notificações de prova social.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Lock,
  Loader2,
  Package,
  Smartphone,
  UploadCloud,
  Users,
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

// Estilo dos inputs, com o vermelho RivoPay no focus ring.
const INPUT =
  'h-14 w-full rounded-xl border border-slate-200 bg-white px-5 text-base text-slate-900 outline-none placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-[#ef233c]'

// Facebook Pixel: função stub com as propriedades padrão do fbevents (queue/loaded/version).
type FbqFn = ((...args: unknown[]) => void) & {
  queue?: unknown[][]
  loaded?: boolean
  version?: string
}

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

// Logo RivoPay para fundos claros (o Logo do chrome usa texto branco).
function LightLogo() {
  return (
    <div className="flex items-center gap-2">
      <div className="size-4 rounded-sm rotate-45 bg-[#ef233c] shadow-[0_0_10px_rgba(239,35,60,0.45)]" />
      <span className="text-base font-bold font-manrope tracking-tight text-slate-900">RivoPay</span>
    </div>
  )
}

// Contagem decrescente de reserva da referência: MM:SS.
function fmtCountdown(msLeft: number): string {
  const total = Math.max(0, Math.floor(msLeft / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

// Contagem da faixa acima do checkout: MM:SS ou HH:MM:SS quando >= 1 hora.
function fmtStripCountdown(msLeft: number): string {
  const total = Math.max(0, Math.floor(msLeft / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const two = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${two(h)}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`
}

// Cor segura para style inline: apenas hex #rrggbb; qualquer outro valor cai no fallback.
function safeHex(value: string | null | undefined, fallback: string): string {
  const t = (value ?? '').trim()
  return /^#[0-9a-fA-F]{6}$/.test(t) ? t : fallback
}

// ===== Prova social =====
// Lista padrão de nomes (usada quando o produtor não define a sua) e os balões
// mostrados no canto inferior direito do checkout: "X acabou de comprar" a cada
// 10 segundos (máx. 11) e, nos índices 1/8/10, o contador de compradores dos
// últimos 30 minutos — fiel ao script toastr de referência.
const DEFAULT_SOCIAL_NAMES = [
  'Ana Paula',
  'Marcos Silva',
  'Juliana Costa',
  'Roberto M.',
  'Fernanda Souza',
  'Carlos Eduardo',
  'Patricia R.',
  'Lucas Oliveira',
  'Camila Dias',
  'Rafael Santos',
  'Beatriz Lima',
  'Thiago Alves',
]

type SocialToast = { id: number; kind: 'purchase' | 'count'; name?: string; count?: number }

export function CheckoutView({ productId, onHome }: { productId: string; onHome: () => void }) {
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [product, setProduct] = useState<CheckoutProduct | null>(null)
  const [bumps, setBumps] = useState<PublicBump[]>([])
  const [pixelId, setPixelId] = useState<string | null>(null)

  const [buyer, setBuyer] = useState({ name: '', email: '', phone: '' })
  const [selectedBumps, setSelectedBumps] = useState<Set<string>>(new Set())
  const [methods, setMethods] = useState({ paypay: true, ekwanza: true })
  const [exitApplied, setExitApplied] = useState(false)
  const [exitShown, setExitShown] = useState(false)
  const [exitClosed, setExitClosed] = useState(false)
  const [creating, setCreating] = useState(false)
  const [order, setOrder] = useState<CreatedOrder | null>(null)
  const [proofPreview, setProofPreview] = useState<{ dataUrl: string; name: string; isImage: boolean } | null>(null)
  const [sendingProof, setSendingProof] = useState(false)
  const [paymentDate, setPaymentDate] = useState('')
  const [nowMs, setNowMs] = useState(Date.now())
  // Faixa de countdown: prazo fixado uma vez por visita + relógio de 1s.
  const [offerDeadline, setOfferDeadline] = useState<number | null>(null)
  const [stripNow, setStripNow] = useState(Date.now())
  // Nota: a faixa via createPortal só chega a renderizar depois de um efeito
  // definir offerDeadline no cliente — portanto document.body existe sempre
  // que o portal é avaliado (nunca corre durante SSR).
  // Prova social: balões activos (cada um é removido após 5 segundos).
  const [socialToasts, setSocialToasts] = useState<SocialToast[]>([])
  const socialSeqRef = useRef(0)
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
    apiGet<{ product: CheckoutProduct; bumps: PublicBump[]; pixelId: string | null; utmifyActive: boolean; methods?: { paypay: boolean; ekwanza: boolean } }>(
      `/api/products/${productId}`,
    )
      .then((data) => {
        if (!alive) return
        setProduct(data.product)
        setBumps(data.bumps)
        setPixelId(data.pixelId)
        if (data.methods) setMethods(data.methods)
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

  // Pop-up de desconto na saída (agora opcional): o popup automático de 50%
  // foi removido — só existe se o produtor activou "Pop-up de desconto ao
  // sair" na configuração do checkout (exitOfferEnabled).
  // Exit-intent: cursor sai pelo topo OU tecla "voltar"
  // antes de existir encomenda. Um estado guard no historico segura a saida
  // para conseguir mostrar a oferta de 50%; "Nao, obrigado" consome o guard.
  useEffect(() => {
    if (!product?.exitOfferEnabled || order || exitShown || exitClosed) return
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
  }, [order?.id])

  // Relógio do countdown de reserva (taca a cada segundo enquanto existir encomenda).
  useEffect(() => {
    if (!order) return
    setNowMs(Date.now())
    const t = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(t)
  }, [order?.id])

  // ===== Faixa de countdown acima do checkout =====
  // O prazo por visita é fixado uma única vez quando o produto carrega (usa
  // countdownMinutes). A faixa desaparece quando a encomenda é criada — a
  // etapa 2 tem o countdown de reserva da referência dentro do cartão.
  const stripActive = offerDeadline !== null && !order
  const stripMsLeft = offerDeadline !== null ? offerDeadline - stripNow : null

  useEffect(() => {
    if (!product || offerDeadline !== null) return
    if (!product.countdownEnabled || (product.countdownMinutes ?? 0) <= 0) return
    setOfferDeadline(Date.now() + (product.countdownMinutes as number) * 60_000)
  }, [product, offerDeadline])

  // Relógio da faixa (taca a cada segundo enquanto a faixa está visível).
  useEffect(() => {
    if (!stripActive) return
    setStripNow(Date.now())
    const t = setInterval(() => setStripNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [stripActive])

  // ===== Prova social: notificações de compra (estilo toastr) =====
  // Um comprador aleatório "acabou de comprar" a cada 10 segundos (máx. 11
  // notificações por visita) e, nos índices 1/8/10, um balão extra com o total
  // de compradores dos últimos 30 minutos. Cada balão some após 5s e tudo
  // para quando a encomenda é criada.
  useEffect(() => {
    if (!product?.socialProofEnabled || order) return
    const custom = (product.socialProofNames ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const names = (custom.length > 0 ? custom : DEFAULT_SOCIAL_NAMES).slice(0, 12)
    const shuffled = [...names].sort(() => Math.random() - 0.5)
    const total = shuffled.length
    const push = (toast: Omit<SocialToast, 'id'>) => {
      const id = ++socialSeqRef.current
      setSocialToasts((prev) => [...prev.slice(-2), { ...toast, id }])
      window.setTimeout(() => {
        setSocialToasts((prev) => prev.filter((x) => x.id !== id))
      }, 5000)
    }
    let i = 0
    const timer = setInterval(() => {
      if (i >= 11) return // número máximo de notificações, como no script original
      if (i === 1 || i === 8 || i === 10) push({ kind: 'count', count: total + i * 3 })
      push({ kind: 'purchase', name: shuffled[i] ?? 'Cliente' })
      i += 1
    }, 10_000)
    return () => clearInterval(timer)
  }, [product, order])

  const baseProductKz = product
    ? product.promoPriceKz && product.promoPriceKz > 0
      ? product.promoPriceKz
      : product.priceKz
    : 0
  const productKz = exitApplied ? Math.round(baseProductKz / 2) : baseProductKz
  const bumpKz = bumps.filter((b) => selectedBumps.has(b.id)).reduce((acc, b) => acc + b.priceKz, 0)
  const totalKz = productKz + bumpKz
  const phoneDigits = buyer.phone.replace(/\D/g, '')
  const canPay = buyer.name.trim().length >= 2 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyer.email) && phoneDigits.length >= 9

  // O comprador não escolhe o provedor: o servidor decide entre os métodos que
  // o produtor deixou activos (aba Integrações) e as referências do produto.
  // O mesmo cálculo vive no POST /api/checkout — isto é só para o logo correcto.
  const provider: Provider = useMemo(() => {
    const wantsEkwanza = !(product?.paypayReference ?? '').trim() && (product?.ekwanzaReference ?? '').trim()
    if (wantsEkwanza && methods.ekwanza) return 'EKWANZA'
    if (methods.paypay) return 'PAYPAY'
    if (methods.ekwanza) return 'EKWANZA'
    return 'PAYPAY'
  }, [methods, product?.paypayReference, product?.ekwanzaReference])
  const providerName = provider === 'EKWANZA' ? 'E-Kwanza' : 'PayPay'
  const providerLogo = provider === 'EKWANZA' ? '/logos/ekwanza.webp' : '/logos/paypay.webp'

  // Countdown de reserva: a referência fica reservada durante
  // os minutos configurados pelo produtor. Ao expirar, o comprador gera uma nova.
  const countdownMinutes =
    product?.countdownEnabled && (product.countdownMinutes ?? 0) > 0 ? (product.countdownMinutes as number) : null
  const msLeft = useMemo(() => {
    if (!order || !countdownMinutes) return null
    const created = new Date(order.createdAt).getTime()
    if (Number.isNaN(created)) return null
    return created + countdownMinutes * 60_000 - nowMs
  }, [order?.id, order?.createdAt, countdownMinutes, nowMs])
  const countdownExpired = msLeft !== null && msLeft <= 0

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
    if (!(file.type.startsWith('image/') || file.type === 'application/pdf' || /\.(jpe?g|png|webp|pdf)$/i.test(file.name))) {
      toast({ title: 'Escolhe uma imagem (print) ou um documento PDF.', variant: 'destructive' })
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
    if (!/[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}/.test(buyer.email)) {
      toast({ title: 'Confirma o email usado nesta encomenda.', variant: 'destructive' })
      return
    }
    setSendingProof(true)
    try {
      await apiSend(`/api/checkout/${order.id}`, 'PATCH', {
        proofName: proofPreview.name,
        proofUrl: proofPreview.dataUrl,
        paymentDate: paymentDate || null,
      })
      fireFbq('Purchase', { value: order.totalKz, currency: 'AOA' }, `order-${order.id}`)
      // Após o envio, o comprador é levado à página da encomenda.
      window.location.assign(`/o/${order.id}`)
    } catch (e) {
      toast({ title: 'Erro ao enviar comprovativo', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
      setSendingProof(false)
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-white px-5 py-16 text-center text-slate-500">
        <p>A carregar…</p>
      </main>
    )
  }

  if (loadError || !product) {
    return (
      <main className="min-h-screen bg-white px-5 py-24 text-center text-slate-900">
        <h1 className="text-3xl font-bold font-manrope">Produto não encontrado</h1>
        <p className="mt-3 text-slate-500">
          {loadError ?? 'Este produto não está disponível ou o link já não é válido.'}
        </p>
      </main>
    )
  }

  const paySteps = [
    `Abre a aplicação ${providerName} ou a aplicação do teu banco.`,
    'Escolhe Pagamentos → Pagamento por referência.',
    'Introduz a entidade e a referência apresentadas acima.',
    `Confirma o valor a pagar: ${kz(order ? order.totalKz : totalKz)}.`,
    'Finaliza o pagamento e guarda o comprovativo (captura de ecrã ou PDF).',
    'Volta a esta página e envia o comprovativo na área abaixo.',
  ]

  // Cores da faixa (hex validado; cai para o padrão RivoPay se inválido).
  const stripBg = safeHex(product.countdownBgColor, '#ef233c')
  const stripFg = safeHex(product.countdownTextColor, '#ffffff')

  return (
    <main className="min-h-screen bg-slate-50 px-3 py-5 text-slate-900 [color-scheme:light] sm:py-10">
      {/* Faixa de countdown COLADA ao topo do ecrã, sempre visível ao rolar.
          É renderizada via portal directamente em document.body: assim o
          position:fixed é sempre relativo à viewport real, imune a transform /
          filter / will-change de qualquer ancestral (que transformariam o fixed
          em absoluto e fariam a faixa descer junto com a página). translateZ(0)
          dá-lhe camada própria de composição no browser (evita o atraso de
          repaint do fixed em iOS durante o scroll — nalguns telemóveis a faixa
          parecia "rolar" uns milissegundos atrás do conteúdo). O espaçador
          abaixo reserva a mesma altura (40px) para o conteúdo não ficar
          escondido por baixo da faixa. */}
      {stripActive && stripMsLeft !== null
        && createPortal(
          <div
            className="fixed inset-x-0 top-0 z-[60] py-2.5 text-center text-sm font-semibold shadow-sm"
            style={{
              backgroundColor: stripBg,
              color: stripFg,
              transform: 'translateZ(0)',
              willChange: 'transform',
            }}
            role="timer"
            aria-live="polite"
          >
            <Clock className="mr-1 inline size-4 align-[-2px]" /> A oferta expira em{' '}
            <span className="font-mono font-black tabular-nums">{fmtStripCountdown(stripMsLeft)}</span>
          </div>,
          document.body,
        )}
      {stripActive && stripMsLeft !== null && <div aria-hidden className="h-10" />}
      <div className="mx-auto max-w-xl">
        <div id="rivo-checkout-card" className="scroll-mt-16 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          {product.bannerUrl && (
            /* Banner integral: sem altura fixa nem corte — aparece por inteiro na proporcao original. */
            <img src={product.bannerUrl} alt={`Banner de ${product.title}`} className="block w-full" />
          )}

          <div className="flex items-center justify-center gap-2 bg-slate-900 py-3 text-base font-bold text-white">
            <Lock className="size-5" /> Pagamento por referência
          </div>

          <div className="p-5 sm:p-7">
            {/* Cabeçalho do produto */}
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

            {order ? (
              /* ===== ETAPA 2: referencia + envio do comprovativo ===== */
              <div className="space-y-6 pt-6">
                <div className="flex items-end justify-between">
                  <p className="text-sm text-slate-500">
                    Encomenda <span className="font-mono font-semibold text-slate-900">{order.number}</span>
                  </p>
                  <p className="text-2xl font-bold text-[#ef233c]">{kz(order.totalKz)}</p>
                </div>

                {/* Countdown de reserva */}
                {msLeft !== null && (
                  <div
                    className={`rounded-2xl border p-5 text-center ${
                      countdownExpired
                        ? 'border-slate-200 bg-slate-100'
                        : 'border-[#ef233c]/30 bg-[#ef233c]/[0.06]'
                    }`}
                    role="timer"
                    aria-live="polite"
                  >
                    {countdownExpired ? (
                      <>
                        <p className="text-lg font-bold text-slate-900 font-manrope">Referência expirada</p>
                        <p className="mt-1 text-sm text-slate-600">
                          O tempo de reserva terminou. Gera uma nova referência para concluir o pagamento.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            // Regenera a referência sem perder os dados do
                            // comprador: a nova encomenda é criada com o mesmo form.
                            setOrder(null)
                            setProofPreview(null)
                          }}
                          className="mt-4 h-12 w-full rounded-xl bg-slate-900 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
                        >
                          Gerar nova referência
                        </button>
                      </>
                    ) : (
                      <>
                        <p className="text-sm font-medium text-slate-700">A tua referência está reservada — expira em</p>
                        <p
                          className={`mt-1 font-mono text-5xl font-black tracking-tight text-[#ef233c] ${
                            msLeft < 60_000 ? 'animate-pulse' : ''
                          }`}
                        >
                          {fmtCountdown(msLeft)}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Conclui o pagamento e envia o comprovativo antes do tempo acabar.
                        </p>
                      </>
                    )}
                  </div>
                )}

                {/* Painel Entidade / Referência (vermelho RivoPay) */}
                <div className="grid grid-cols-2 gap-3 rounded-2xl bg-[#ef233c]/[0.06] p-5">
                  <div className="col-span-2 flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Pagamento por referência</span>
                    <img src={providerLogo} alt={providerName} className="h-6 w-auto rounded" />
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Entidade</span>
                    <p className="mt-1 font-mono text-2xl font-bold">{order.entity}</p>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500">Referência</span>
                    <p className="mt-1 break-all font-mono text-2xl font-bold">{order.reference}</p>
                  </div>
                  <div className="col-span-2">
                    <span className="text-xs text-slate-500">Valor</span>
                    <p className="mt-1 font-mono text-lg font-bold">{kz(order.totalKz)}</p>
                  </div>
                </div>

                {/* Como pagar */}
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

                {/* Envio do comprovativo (zona verde) */}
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
                          <UploadCloud className="size-5" /> {proofPreview.name}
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
                      required
                      accept="image/*,application/pdf"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) void pickProof(f)
                      }}
                    />
                  </label>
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
                            {b.imageUrl && (
                              <img src={b.imageUrl} alt={b.title} className="size-20 shrink-0 rounded-xl object-cover" />
                            )}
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

                <div className="flex flex-col items-center gap-2 border-t border-slate-200 pt-5">
                  <img src={providerLogo} alt={providerName} className="h-9 w-auto rounded-lg border border-slate-200 bg-white px-3 py-1.5" />
                  <p className="text-sm text-slate-500">Pagamento por referência — {providerName}</p>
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
                    <span className="block text-sm text-white/80">Paga por Entidade e Referência</span>
                  </span>
                </button>
                {!canPay && <p className="text-center text-sm text-slate-400">Preencha os campos acima para continuar</p>}
              </form>
            )}

            {/* Nota legal + assinatura da plataforma */}
            <p className="mt-6 px-2 text-center text-sm leading-6 text-slate-500">
              Ao continuar, declaro que concordo que a RivoPay processa este pedido em nome do vendedor e não é
              responsável pelo conteúdo do produto. A encomenda só é aprovada depois de o vendedor confirmar o
              pagamento; o envio do comprovativo, por si só, não confirma a compra.
            </p>
            <p className="mt-5 text-center text-xs text-slate-500">Checkout processado pela RivoPay.</p>
          </div>
        </div>

        {/* Oferta de saída */}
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
                {product.exitOfferTitle?.trim() || 'Espera! Temos uma oferta para ti.'}
              </h2>
              <p className="mt-3 text-sm text-slate-600">
                {product.exitOfferText?.trim() || 'Antes de sair, aproveita 50% de desconto nesta compra.'}
              </p>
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
                Quero 50% de desconto
              </button>
              <button type="button" onClick={declineExit} className="mt-4 text-sm text-slate-500 underline">
                Não, obrigado. Continuar sem desconto.
              </button>
            </div>
          </div>
        )}

        {/* Prova social: balões de compra no canto inferior direito (estilo toastr). */}
        {socialToasts.length > 0 && (
          <div
            aria-live="polite"
            className="pointer-events-none fixed bottom-4 right-4 z-[90] flex w-[min(88vw,340px)] flex-col gap-2"
          >
            {socialToasts.map((t) => (
              <div
                key={t.id}
                className="rivo-social-toast pointer-events-auto flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl"
              >
                <span
                  className={`grid size-8 shrink-0 place-items-center rounded-full text-white ${
                    t.kind === 'purchase' ? 'bg-emerald-500' : 'bg-sky-500'
                  }`}
                >
                  {t.kind === 'purchase' ? <Check className="size-4" /> : <Users className="size-4" />}
                </span>
                <p className="min-w-0 text-sm leading-5 text-slate-700">
                  <button
                    type="button"
                    onClick={() =>
                      document
                        .getElementById('rivo-checkout-card')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    }
                    className="font-bold text-[#ef233c] transition-colors hover:underline"
                  >
                    Garanta a sua vaga também!
                  </button>{' '}
                  {t.kind === 'purchase'
                    ? `${t.name} acabou de comprar.`
                    : `${t.count} pessoas compraram nos últimos 30 minutos.`}
                </p>
              </div>
            ))}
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
  // One-shot: fires the public AI analysis trigger the first time we see the
  // order waiting with a proof. Serverless hosts may freeze background work
  // started in the PATCH response, so this call runs the analysis inside its
  // own request (rate-limited server-side; polling picks the verdict up).
  const analyzeTriggered = useRef(false)

  const load = useCallback(async () => {
    try {
      const data = await apiGet<OrderStatus>(`/api/checkout/${orderId}`)
      setStatus(data)
      if (data.order.status === 'PROOF_SENT' && !analyzeTriggered.current) {
        analyzeTriggered.current = true
        void apiSend<{ ok: boolean }>(`/api/checkout/${orderId}/analyze`, 'POST').catch(() => {})
      }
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
                      {/* Nome do vendedor oculto por pedido — o comprador nunca
                          ve dados pessoais do produtor nesta pagina. */}
                      {fmtDateTime(status.order.createdAt)}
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
