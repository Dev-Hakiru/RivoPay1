// Server-side tracking: Meta Conversions API (Purchase) + UTMify conversion events.
// Best-effort: failures never break the checkout flow, they are returned for logging.
import { db } from '@/lib/db'
import { createHash } from 'crypto'

type MetaPurchaseInput = {
  eventId: string
  valueKz: number
  buyerEmail: string
  buyerPhone?: string | null
  buyerName?: string
  productName: string
  orderId: string
}

export type TrackingResult = { ok: boolean; skipped?: boolean; reason?: string; status?: number; error?: string | null }

function sha256(value: string): string {
  return createHash('sha256').update(value.trim().toLowerCase()).digest('hex')
}

export async function sendMetaPurchase(sellerId: string, input: MetaPurchaseInput): Promise<TrackingResult> {
  const intg = await db.integration.findFirst({ where: { userId: sellerId, provider: 'META_PIXEL', active: true } })
  if (!intg?.pixelId || !intg.accessToken) {
    return { ok: false, skipped: true, reason: 'Meta Pixel sem CAPI access token' }
  }
  const payload = {
    data: [
      {
        event_name: 'Purchase',
        event_time: Math.floor(Date.now() / 1000),
        event_id: `order-${input.orderId}`,
        action_source: 'website',
        user_data: {
          em: [sha256(input.buyerEmail)],
          ...(input.buyerPhone ? { ph: [sha256(input.buyerPhone.replace(/\D/g, ''))] } : {}),
          ...(input.buyerName ? { fn: [sha256(input.buyerName.split(' ')[0])], ln: [sha256(input.buyerName.split(' ').slice(1).join(' ') || input.buyerName)] } : {}),
        },
        custom_data: {
          currency: 'AOA',
          value: input.valueKz,
          contents: [{ id: input.orderId, item_price: input.valueKz, quantity: 1 }],
          content_name: input.productName,
        },
      },
    ],
  }
  try {
    // 🔒 SEGURANÇA [VULN-PATH-INJ]: pixelId é input do produtor — codificado
    // para não injectar segmentos de path/query na URL da Graph API (CWE-20).
    const res = await fetch(
      `https://graph.facebook.com/v19.0/${encodeURIComponent(intg.pixelId)}/events?access_token=${encodeURIComponent(intg.accessToken)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8000),
      },
    )
    const text = (await res.text().catch(() => '')).slice(0, 500)
    return { ok: res.ok, status: res.status, error: res.ok ? null : text }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

type UtmifyOrderInput = {
  orderId: string
  orderNumber: number
  valueKz: number
  provider: string
  buyerName: string
  buyerEmail: string
  buyerPhone?: string | null
  productName: string
  createdAt: Date
  utm: {
    utmSource?: string | null
    utmMedium?: string | null
    utmCampaign?: string | null
    utmContent?: string | null
    utmTerm?: string | null
    srcParam?: string | null
    sckParam?: string | null
  }
}

export async function sendUtmifyConversion(sellerId: string, order: UtmifyOrderInput): Promise<TrackingResult> {
  const intg = await db.integration.findFirst({ where: { userId: sellerId, provider: 'UTMIFY', active: true } })
  if (!intg?.accessToken) {
    return { ok: false, skipped: true, reason: 'UTMify sem token de API' }
  }
  const payload = {
    orderId: order.orderId,
    orderNumber: order.orderNumber,
    xPlatform: 'RIVO',
    xCode: String(order.orderNumber),
    xValor: (order.valueKz / 100).toFixed(2),
    amountKz: order.valueKz,
    status: 'paid',
    paymentMethod: order.provider.toLowerCase(),
    createdAt: order.createdAt.toISOString(),
    paidAt: new Date().toISOString(),
    customer: {
      name: order.buyerName,
      email: order.buyerEmail,
      phone: order.buyerPhone ?? null,
    },
    products: [
      {
        id: order.orderId,
        name: order.productName,
        value: (order.valueKz / 100).toFixed(2),
        amountKz: order.valueKz,
      },
    ],
    trackingParameters: {
      utm_source: order.utm.utmSource ?? null,
      utm_medium: order.utm.utmMedium ?? null,
      utm_campaign: order.utm.utmCampaign ?? null,
      utm_content: order.utm.utmContent ?? null,
      utm_term: order.utm.utmTerm ?? null,
      src: order.utm.srcParam ?? null,
      sck: order.utm.sckParam ?? null,
    },
  }
  try {
    const res = await fetch('https://backend.api.utmify.com.br/api/apps/conversions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-token': intg.accessToken },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    })
    const text = (await res.text().catch(() => '')).slice(0, 500)
    return { ok: res.ok, status: res.status, error: res.ok ? null : text }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}
