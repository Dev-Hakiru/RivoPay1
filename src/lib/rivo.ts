export const PLANS = [
  {
    id: 'STARTER',
    name: 'Starter',
    priceKz: 5000,
    tagline: 'Para comecares a vender os teus produtos digitais.',
    features: ['Ate 10 produtos no catalogo', 'Checkout por referencia', 'Comprovativos e aprovacoes', 'Suporte por email'],
    highlight: false,
  },
  {
    id: 'PRO',
    name: 'Pro',
    priceKz: 12500,
    tagline: 'Para produtores que querem crescer e automatizar mais processos.',
    features: ['Produtos ilimitados', 'Order Bump, Upsell e Downsell', 'Tracking UTM + Meta Pixel', 'Suporte prioritario'],
    highlight: true,
  },
  {
    id: 'BUSINESS',
    name: 'Business',
    priceKz: 25000,
    tagline: 'Para operacoes com volume e equipas.',
    features: ['Tudo do plano Pro', 'Webhooks e API', 'Relatorios avancados', 'Onboarding dedicado'],
    highlight: false,
  },
] as const

export function kz(value: number): string {
  return `${new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 0 }).format(value)} Kz`
}

export function planLabel(plan: string): string {
  if (plan === 'TRIAL') return 'Teste gratuito'
  if (plan === 'STARTER') return 'Starter'
  if (plan === 'PRO') return 'Pro'
  if (plan === 'BUSINESS') return 'Business'
  return plan
}

export function statusLabel(status: string): string {
  const map: Record<string, string> = {
    PENDING: 'Aguarda pagamento',
    PROOF_SENT: 'Comprovativo em analise',
    APPROVED: 'Aprovada',
    REJECTED: 'Nao confirmada',
    TRIALING: 'Teste gratuito',
    ACTIVE: 'Activa',
    EXPIRED: 'Expirada',
    SUSPENDED: 'Suspensa',
  }
  return map[status] ?? status
}

export function providerLabel(provider: string): string {
  const map: Record<string, string> = {
    PAYPAY: 'PayPay (referencia)',
    EKWANZA: 'E-Kwanza (referencia)',
  }
  return map[provider] ?? provider
}

export function fmtDate(d: string | Date | null | undefined): string {
  if (!d) return '-'
  const date = typeof d === 'string' ? new Date(d) : d
  return date.toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

export function fmtDateTime(d: string | Date | null | undefined): string {
  if (!d) return '-'
  const date = typeof d === 'string' ? new Date(d) : d
  return date.toLocaleString('pt-PT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export const CATEGORY_OPTIONS = ['Infoproduto', 'Ebook', 'Curso', 'Mentoria', 'Software', 'Template', 'Servico']
export const PRODUCT_TYPE_OPTIONS = [
  { value: 'EBOOK', label: 'Ebook / PDF' },
  { value: 'COURSE', label: 'Curso' },
  { value: 'MENTORSHIP', label: 'Mentoria' },
  { value: 'SOFTWARE', label: 'Software' },
  { value: 'OTHER', label: 'Outro' },
]
