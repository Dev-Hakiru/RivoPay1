'use client'

// Checkout público do RivoPay — cópia 1:1 do checkout da KuboPay (kubopay.online):
// cartão único max-w-xl sobre fundo claro (slate-50), faixa escura "Pagamento por
// referência", "Seus Dados" com telefone +244 fixo, order bumps tracejados, botão
// único grande "Pagamento por Referência", painel Entidade/Referência, "Como pagar"
// numerado, zona de envio do comprovativo (verde) com data do pagamento e oferta de
// saída (50% OFF). Identidade RivoPay: vermelho #ef233c (em vez do violeta da
// KuboPay) + font-manrope. Sem seletor de provedor (o comprador não escolhe — igual
// à KuboPay); a entidade (PayPay 10116 / E-Kwanza 525) vem da configuração do
// produto e a referência manual é aplicada sem titular. Countdown de reserva
// (countdownMinutes) igual à KuboPay, sem qualquer referência ao Multicaixa.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  Lock,
  Loader2,
  Package,
  Smartphone,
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

// Estilo dos inputs (igual ao da KuboPay, com o vermelho RivoPay no focus ring).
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

// Logo RivoPay para fundos claros (o Logo do chrome usa texto branco).
function LightLogo() {
  return (
    <div className="flex items-center gap-2">
      <div className="size-4 rounded-sm rotate-45 bg-[#ef233c] shadow-[0_0_10px_rgba(239,35,60,0.45)]" />
      <span className="text-base font-bold font-manrope tracking-tight text-slate-900">RivoPay</span>
    </div>
  )
}

// Contagem decrescente de reserva (copia da KuboPay): MM:SS.
function fmtCountdown(msLeft: number): string {
  const total = Math.max(0, Math.floor(msLeft / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}
