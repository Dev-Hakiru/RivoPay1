// Real webhook dispatch: signs payloads with HMAC-SHA256 and logs every attempt.
import { db } from '@/lib/db'
import { createHmac } from 'crypto'

export type WebhookEvent =
  | 'order.created' // compra registada no checkout (aguarda comprovativo)
  | 'order.approved'
  | 'subscription.approved'
  | 'webhook.test'

const TIMEOUT_MS = 8000

// 🔒 SEGURANÇA [VULN-SSRF]: o servidor faz fetch de URLs registadas por
// produtores. Sem validação, um produtor podia apontar o webhook para
// serviços internos ou metadata endpoints (CWE-918). Bloqueia: esquemas
// não-HTTP(S), credenciais na URL, hostnames internos e IPs literais em
// gamas privadas/link-local. Nota: DNS-rebinding continua fora do alcance
// desta validação (mitigação completa exige pinning de resolução).
export function assertSafeWebhookUrl(raw: string): void {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    throw new Error('webhook_url_invalida')
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('webhook_url_invalida')
  if (u.username || u.password) throw new Error('webhook_url_invalida')

  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (!host) throw new Error('webhook_url_invalida')
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) {
    throw new Error('webhook_url_invalida')
  }

  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])]
    const privateRanges =
      a === 0 || // "this network"
      a === 10 || // 10.0.0.0/8
      a === 127 || // loopback
      (a === 169 && b === 254) || // link-local / IMDS
      (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12
      (a === 192 && b === 168) || // 192.168.0.0/16
      (a === 100 && b >= 64 && b <= 127) || // CGNAT
      a >= 224 // multicast/reservado
    if (privateRanges) throw new Error('webhook_url_invalida')
  }

  if (host.includes(':')) {
    // IPv6 literal: bloqueia loopback, unique-local (fc00::/7) e link-local (fe80::/10).
    const low = host.toLowerCase()
    if (low === '::1' || low === '::' || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe8') || low.startsWith('fe9') || low.startsWith('fea') || low.startsWith('feb')) {
      throw new Error('webhook_url_invalida')
    }
  }
}

export type DeliveryResult = {
  webhookId: string
  url: string
  ok: boolean
  statusCode: number | null
  error: string | null
  deliveryId: string
}

async function deliver(
  webhook: { id: string; url: string; secret: string | null },
  event: WebhookEvent,
  payload: Record<string, unknown>,
): Promise<DeliveryResult> {
  const body = JSON.stringify({
    event,
    sentAt: new Date().toISOString(),
    data: payload,
  })
  const signature = webhook.secret ? createHmac('sha256', webhook.secret).update(body).digest('hex') : null

  let ok = false
  let statusCode: number | null = null
  let responseText: string | null = null
  let error: string | null = null

  try {
    // 🔒 SEGURANÇA [VULN-SSRF]: valida a URL no ponto de uso (Lei 12), mesmo
    // que o registo já tenha validado — zero-trust entre registo e despacho.
    assertSafeWebhookUrl(webhook.url)
    const res = await fetch(webhook.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'RIVO-Webhooks/1.0',
        'X-Rivo-Event': event,
        ...(signature ? { 'X-Rivo-Signature': `sha256=${signature}` } : {}),
      },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    statusCode = res.status
    ok = res.ok
    responseText = (await res.text().catch(() => '')).slice(0, 1000)
    if (!ok) error = `HTTP ${res.status}`
  } catch (e) {
    error = e instanceof Error ? e.message : String(e)
  }

  const delivery = await db.webhookDelivery.create({
    data: {
      webhookId: webhook.id,
      event,
      status: ok ? 'SUCCESS' : 'FAILED',
      statusCode,
      payload: body.slice(0, 8000),
      response: responseText,
      error: error?.slice(0, 500),
    },
  })

  return { webhookId: webhook.id, url: webhook.url, ok, statusCode, error, deliveryId: delivery.id }
}

// Fire every active webhook that listens to this event.
//
// opts.sellerId: when set (order events), producer-owned endpoints (Webhook.userId)
// only fire for their own orders; admin-registered plan endpoints (userId null)
// keep firing for every order on that plan. Without sellerId (subscription
// events) only admin-registered plan endpoints apply.
export async function dispatchWebhooks(
  event: WebhookEvent,
  plan: string,
  payload: Record<string, unknown>,
  opts?: { sellerId?: string },
): Promise<DeliveryResult[]> {
  const hooks = await db.webhook.findMany({
    where: {
      active: true,
      plan,
      ...(opts?.sellerId ? { OR: [{ userId: opts.sellerId }, { userId: null }] } : {}),
    },
  })
  const matches = hooks.filter((w) =>
    w.events
      .split(',')
      .map((e) => e.trim())
      .includes(event),
  )
  const results: DeliveryResult[] = []
  for (const hook of matches) {
    try {
      results.push(await deliver(hook, event, payload))
    } catch (e) {
      results.push({
        webhookId: hook.id,
        url: hook.url,
        ok: false,
        statusCode: null,
        error: e instanceof Error ? e.message : String(e),
        deliveryId: '',
      })
    }
  }
  return results
}

export async function testWebhookById(webhookId: string): Promise<DeliveryResult> {
  const hook = await db.webhook.findUnique({ where: { id: webhookId } })
  if (!hook) throw new Error('Webhook nao encontrado.')
  return deliver(hook, 'webhook.test', {
    message: 'Evento tecnico de teste da plataforma RIVO.',
    plan: hook.plan,
  })
}
