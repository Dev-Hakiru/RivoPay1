// Serve os icones do PWA (PNG) a partir das constantes base64 em
// src/lib/pwa-icons.ts. Mantido como texto no repo: funciona em qualquer
// deploy (incl. Vercel) sem ficheiros binarios. Cache imutavel — o conteudo
// dos icones nunca muda para o mesmo nome.
import { ICON_512_B64, ICON_192_B64, ICON_MASKABLE_512_B64, ICON_180_B64 } from '@/lib/pwa-icons'

type Ctx = { params: Promise<{ name: string }> }

const ICONS: Record<string, string> = {
  'icon-512.png': ICON_512_B64,
  'icon-192.png': ICON_192_B64,
  'icon-maskable-512.png': ICON_MASKABLE_512_B64,
  'apple-touch-icon.png': ICON_180_B64,
}

export async function GET(_req: Request, { params }: Ctx) {
  const { name } = await params
  const b64 = ICONS[name]
  if (!b64) return new Response('Not found', { status: 404 })
  const buf = Buffer.from(b64, 'base64')
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'image/png',
      'Content-Length': String(buf.length),
      // Imutavel: para trocar o icone, muda o nome do ficheiro na rota.
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  })
}
