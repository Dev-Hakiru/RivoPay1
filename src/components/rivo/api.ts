// Client-side API helpers + shared types for RIVO.

export type SessionUser = {
  id: string
  name: string
  email: string
  phone: string | null
  role: string
}

export type Subscription = {
  id: string
  plan: string
  status: string
  startedAt: string
  expiresAt: string
}

export type Product = {
  id: string
  sellerId: string
  slug?: string | null
  title: string
  headline: string | null
  description: string | null
  category: string
  productType: string
  priceKz: number
  promoPriceKz: number | null
  coverUrl: string | null
  bannerUrl: string | null
  fileUrl?: string | null
  fileName?: string | null
  deliveryLink: string | null
  checkoutHeadline?: string | null
  checkoutSubtext?: string | null
  countdownEnabled?: boolean
  countdownMinutes?: number
  countdownBgColor?: string | null
  countdownTextColor?: string | null
  exitOfferEnabled?: boolean
  exitOfferTitle?: string | null
  exitOfferText?: string | null
  socialProofEnabled?: boolean
  socialProofNames?: string | null
  showBumps?: boolean
  badgeText?: string | null
  guaranteeText?: string | null
  paypayReference?: string | null
  ekwanzaReference?: string | null
  active: boolean
  createdAt: string
  sellerName?: string | null
  sellerEmail?: string | null
  _count?: { bumps: number; orders: number }
}

export type Bump = {
  id: string
  productId: string
  title: string
  description: string | null
  imageUrl: string | null
  priceKz: number
  active: boolean
}

export type OrderRow = {
  id: string
  number: number
  sellerName?: string
  productTitle: string
  buyerName: string
  buyerEmail: string
  buyerPhone?: string | null
  totalKz: number
  status: string
  provider: string
  hasProof?: boolean
  aiVerdict?: string | null
  createdAt: string
  reviewedAt?: string | null
  utmSource?: string | null
  utmMedium?: string | null
  utmCampaign?: string | null
  utmContent?: string | null
  utmTerm?: string | null
  srcParam?: string | null
  sckParam?: string | null
}

export type OrderFull = OrderRow & {
  entity: string
  reference: string
  productKz: number
  bumpKz: number
  discountKz: number
  proofName: string | null
  proofUrl: string | null
  rejectReason: string | null
  productTitle: string
  sellerName?: string | null
  sellerEmail?: string | null
  aiVerdict?: string | null
  aiAnalysis?: string | null
  aiAnalyzedAt?: string | null
}

export type ProofAnalysis = {
  verdict: 'APPROVED' | 'REJECTED' | 'UNCERTAIN'
  confidence: number
  isPaymentProof: boolean
  summary: string
  detected: {
    amountKz: number | null
    entity: string | null
    reference: string | null
    provider: string | null
    date: string | null
  }
  warnings: string[]
  autoApproved?: boolean // presente quando a IA liberou a venda automaticamente
}

export type Metrics = {
  period: number
  approvedKz: number
  approvedCount: number
  pendingCount: number
  ordersCount: number
  balanceKz?: number
  series: Array<{ date: string; count: number; kz: number }>
  topProducts: Array<{ title: string; count: number; kz: number }>
  recentOrders: Array<{
    id: string
    number: number
    productTitle: string
    buyerName: string
    totalKz: number
    status: string
    createdAt: string
  }>
  subscription: Subscription | null
  productsCount: number
  bumpsCount: number
}

export type Integration = {
  id: string
  provider: string
  accountName: string | null
  entity: string | null
  reference: string | null
  pixelId: string | null
  accessToken: string | null
  active: boolean
  userId?: string
  userName?: string | null
  userEmail?: string | null
}

export type SubscriptionPayment = {
  id: string
  userId?: string
  userName?: string
  userEmail?: string
  plan: string
  amountKz: number
  provider: string
  entity: string
  reference: string
  proofName: string | null
  proofUrl: string | null
  status: string
  createdAt: string
  reviewedAt: string | null
}

export type Customer = {
  email: string
  name: string
  phone: string | null
  ordersCount: number
  approvedCount: number
  totalKz: number
  lastOrderAt: string
}

export type BalanceEventRow = {
  id: string
  userId: string
  userName?: string
  userEmail?: string
  amountKz: number
  balanceAfterKz: number
  kind: string
  note: string | null
  orderNumber: number | null
  byAdminName: string | null
  createdAt: string
}

export type AdminOverview = {
  sellers: Array<{
    id: string
    name: string
    email: string
    createdAt: string
    subscription: Subscription | null
    productsCount: number
    approvedOrders: number
    approvedKz: number
    balanceKz: number
  }>
  subPayments: SubscriptionPayment[]
  stats: {
    sellers: number
    activeSubs: number
    trialSubs: number
    expiredSubs: number
    convertedUsers: number
    planRevenueKz: number
    ordersCount: number
    ordersApproved: number
    gmvKz: number
    producersBalanceKz: number
  }
  reports: {
    revenueByPlan: Array<{ plan: string; kz: number; count: number }>
    ordersByDay: Array<{ date: string; count: number }>
  }
  audits: Array<{
    id: string
    action: string
    meta: string | null
    actorName: string
    createdAt: string
  }>
  webhooks: Array<{
    id: string
    webhookId: string
    event: string
    status: string
    statusCode: number | null
    error: string | null
    createdAt: string
    webhook?: { plan: string; url: string }
  }>
  balanceEvents?: BalanceEventRow[]
}

export type WebhookDeliveryRow = {
  id: string
  webhookId: string
  event: string
  status: string
  statusCode: number | null
  error: string | null
  createdAt: string
  webhook?: { plan: string; url: string }
}

export type AdminProduct = {
  id: string
  sellerId: string
  sellerName: string
  sellerEmail: string
  title: string
  category: string
  productType: string
  priceKz: number
  promoPriceKz: number | null
  coverUrl: string | null
  active: boolean
  slug: string | null
  createdAt: string
  _count?: { bumps: number; orders: number }
}

export type NotificationItem = {
  id: string
  title: string
  body: string | null
  kind: string
  read: boolean
  createdAt: string
}

export type CheckoutProduct = {
  id: string
  title: string
  headline: string | null
  description: string | null
  category: string
  productType: string
  priceKz: number
  promoPriceKz: number | null
  coverUrl: string | null
  bannerUrl: string | null
  checkoutHeadline?: string | null
  checkoutSubtext?: string | null
  countdownEnabled?: boolean
  countdownMinutes?: number
  countdownBgColor?: string | null
  countdownTextColor?: string | null
  exitOfferEnabled?: boolean
  exitOfferTitle?: string | null
  exitOfferText?: string | null
  socialProofEnabled?: boolean
  socialProofNames?: string | null
  showBumps?: boolean
  badgeText?: string | null
  guaranteeText?: string | null
  paypayReference?: string | null
  ekwanzaReference?: string | null
  sellerName: string
}

export type PublicBump = { id: string; title: string; description: string | null; imageUrl: string | null; priceKz: number }

export type CreatedOrder = {
  id: string
  number: number
  status: string
  provider: string
  entity: string
  reference: string
  productKz: number
  bumpKz: number
  discountKz: number
  totalKz: number
  createdAt: string
}

async function readError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string }
    return data.error ?? `Erro ${res.status}`
  } catch {
    return `Erro ${res.status}`
  }
}

export async function apiGet<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error(await readError(res))
  return (await res.json()) as T
}

export async function apiSend<T>(url: string, method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) throw new Error(await readError(res))
  return (await res.json()) as T
}

// Chunked file upload: slices the file into ~900 KB base64 blocks so no single
// request ever carries a huge body (fixes the 502 on slow gateways).
export async function uploadFileChunked(
  file: File,
  kind: 'IMAGE' | 'PRODUCT_FILE',
  onProgress?: (pct: number) => void,
): Promise<{ url: string; fileName: string }> {
  const init = await apiSend<{ uploadId: string; chunkSize: number }>('/api/uploads', 'POST', {
    phase: 'init',
    kind,
    fileName: file.name,
    mime: file.type || 'application/octet-stream',
    size: file.size,
  })
  const chunkSize = Math.min(Math.max(init.chunkSize || 900_000, 100_000), 1_400_000)
  const total = Math.ceil(file.size / chunkSize)
  try {
    for (let i = 0; i < total; i++) {
      const slice = file.slice(i * chunkSize, Math.min((i + 1) * chunkSize, file.size))
      const buf = new Uint8Array(await slice.arrayBuffer())
      let bin = ''
      const step = 0x8000
      for (let j = 0; j < buf.length; j += step) {
        bin += String.fromCharCode(...buf.subarray(j, Math.min(j + step, buf.length)))
      }
      await apiSend<{ received: number }>('/api/uploads', 'POST', {
        phase: 'chunk',
        uploadId: init.uploadId,
        data: btoa(bin),
      })
      if (onProgress) onProgress(Math.round(((i + 1) / total) * 100))
    }
    const done = await apiSend<{ url: string; fileName: string }>('/api/uploads', 'POST', {
      phase: 'finish',
      uploadId: init.uploadId,
    })
    return { url: done.url, fileName: done.fileName }
  } catch (e) {
    try {
      await apiSend('/api/uploads', 'POST', { phase: 'abort', uploadId: init.uploadId })
    } catch {}
    throw e
  }
}

export async function fileToDataUrl(file: File): Promise<string> {
  // PDFs sao rasterizados AQUI (e nao so no chamador) porque o checkout e a
  // prova de subscricao chamam fileToDataUrl directamente: assim TODAS as
  // submissoes de comprovativo saem como imagem analisavel por TODOS os
  // providers da cadeia (Google, Z.ai, ...). PDFs em bruto apenas funcionam
  // no caminho nativo (Google inline_data / Mistral document_url); na camada
  // OpenAI-compat penduram ate timeout. Se o render falhar (PDF protegido,
  // worker CDN inacessivel), envia o PDF original e a analise usa o caminho
  // nativo — degradacao segura.
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    try {
      return await pdfFirstPageToImage(file)
    } catch {
      // segue para o caminho bruto abaixo
    }
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Nao foi possivel ler o ficheiro.'))
    reader.readAsDataURL(file)
  })
}

// Rasterize (SVG included) + downscale + compress any image to a JPEG/PNG data URL.
// Keeps uploads small and makes them readable by the AI vision model.
export async function imageToNormalizedDataUrl(file: File, maxDim = 1600): Promise<string> {
  const raw = await fileToDataUrl(file)
  if (file.type === 'application/pdf') return raw
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('Imagem invalida.'))
      image.src = raw
    })
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1))
    const w = Math.max(1, Math.round((img.width || 1) * scale))
    const h = Math.max(1, Math.round((img.height || 1) * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return raw
    ctx.drawImage(img, 0, 0, w, h)
    return canvas.toDataURL('image/jpeg', 0.86)
  } catch {
    return raw
  }
}

// Rasteriza a 1.a pagina de um PDF para JPEG com o pdf.js (build legacy,
// compativel com browsers/telemoveis mais antigos) e devolve um data URL
// comprimido. Motivo: a cadeia de visao le imagens em TODOS os providers,
// mas PDFs em bruto apenas no Google (inline_data) e Mistral (document_url) —
// os fallbacks OpenAI-compat (Z.ai, OpenRouter...) penduram. Com a pagina
// convertida para imagem, qualquer comprovativo em PDF e analisado por
// qualquer modelo da cadeia (e o comprador ve a pre-visualizacao como imagem).
// O worker vem do CDN na MESMA versao do pacote (ver pdfjs-dist no
// package.json): compativel com qualquer bundler (webpack/turbopack) sem
// configuracao extra. Se o render falhar (CDN inacessivel, PDF protegido),
// o chamador envia o PDF bruto e a analise usa o caminho nativo.
const PDFJS_VERSION = '5.7.284'
export async function pdfFirstPageToImage(file: File, maxDim = 1600): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/legacy/build/pdf.worker.min.mjs`
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  try {
    const page = await doc.getPage(1)
    const base = page.getViewport({ scale: 1 })
    // A4 (~595x842 pt) fica com ~1.9x; limite de 2.5x para PDFs pequenos.
    const scale = Math.max(1, Math.min(2.5, maxDim / Math.max(base.width, base.height)))
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas indisponivel.')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport }).promise
    return canvas.toDataURL('image/jpeg', 0.9)
  } finally {
    void doc.destroy().catch(() => {})
  }
}

export function downloadCsv(filename: string, rows: Array<Record<string, unknown>>) {
  if (rows.length === 0) return
  const headers = Object.keys(rows[0])
  const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))].join('\n')
  const blob = new Blob(["\uFEFF" + csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
