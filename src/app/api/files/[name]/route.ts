import { getSessionUser, jsonError, handleRouteError } from '@/lib/session'
import { readStoredFile } from '@/lib/storage'
import { db } from '@/lib/db'

type Ctx = { params: Promise<{ name: string }> }

// 🔒 SEGURANÇA [VULN-XSS-FILE]: só estas mimes podem ser servidas "inline".
// Um upload IMAGE com mime text/html ou image/svg+xml servido inline no
// mesmo origem seria XSS armazenado (CWE-79 / CWE-434). Tudo o resto sai
// como attachment + octet-stream: o browser nunca interpreta o conteúdo.
const INLINE_IMAGE_MIME = /^image\/(png|jpe?g|webp|gif|avif)$/i

// GET /api/files/<id>.<ext>
//  - IMAGE (capa/banner): publico — o checkout precisa de mostrar as imagens.
//  - PRODUCT_FILE (ficheiro de entrega): privado. Aceita:
//      a) sessao do dono (produtor) ou ADMIN;
//      b) ?order=<orderId> quando essa encomenda esta APPROVED e aponta para
//         este ficheiro (download pelo comprador na pagina de estado).
export async function GET(req: Request, { params }: Ctx) {
  try {
    const { name } = await params
    const stored = await readStoredFile(name)
    if (!stored) return jsonError('Ficheiro nao encontrado.', 404)
    const { meta, bytes } = stored

    if (meta.kind !== 'IMAGE') {
      const url = new URL(req.url)
      const orderId = url.searchParams.get('order')
      let allowed = false

      if (orderId) {
        const order = await db.order.findUnique({
          where: { id: orderId },
          select: { status: true, product: { select: { fileUrl: true } } },
        })
        allowed = Boolean(order && order.status === 'APPROVED' && order.product.fileUrl === `/api/files/${name}`)
      }
      if (!allowed) {
        const user = await getSessionUser()
        allowed = Boolean(user && (user.id === meta.ownerId || user.role === 'ADMIN'))
      }
      if (!allowed) return jsonError('Sem permissao para descarregar este ficheiro.', 403)
    }

    const safeName = meta.fileName.replace(/["\\\r\n]/g, '_') || name
    const inline = meta.kind === 'IMAGE' && INLINE_IMAGE_MIME.test(meta.mime || '')
    return new Response(new Uint8Array(bytes), {
      headers: {
        'Content-Type': inline ? (meta.mime || 'application/octet-stream').toLowerCase() : 'application/octet-stream',
        'Content-Length': String(bytes.length),
        'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`,
        'Cache-Control': meta.kind === 'IMAGE' ? 'public, max-age=31536000, immutable' : 'private, no-store',
      },
    })
  } catch (err) {
    return handleRouteError(err)
  }
}
