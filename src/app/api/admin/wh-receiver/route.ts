import { createHash } from 'crypto'

// TEMPORARIO: recetor de webhook para o harness de teste. Regista a entrega
// devolvendo os headers X-Rivo-Event e X-Rivo-Signature + sha256 do corpo,
// que a funcao deliver() guarda em WebhookDelivery.response. Verifica token
// no query string. Removido do codigo imediatamente apos o uso.
const API_TOKEN = '5cd4d0ab534102af01d379f79f1a6f01'

export async function POST(req: Request) {
  const url = new URL(req.url)
  if (url.searchParams.get('t') !== API_TOKEN) {
    return Response.json({ error: 'Token invalido' }, { status: 403 })
  }
  const raw = await req.text()
  const bodySha256 = createHash('sha256').update(raw).digest('hex')
  return Response.json({
    ok: true,
    receivedEvent: req.headers.get('x-rivo-event'),
    receivedSignature: req.headers.get('x-rivo-signature'),
    bodySha256,
    userAgent: req.headers.get('user-agent'),
  })
}
