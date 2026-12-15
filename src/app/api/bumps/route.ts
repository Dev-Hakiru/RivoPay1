import { db } from '@/lib/db'
import { requireUser, handleRouteError, jsonError } from '@/lib/session'

export async function GET(req: Request) {
  try {
    const user = await requireUser()
    const productId = new URL(req.url).searchParams.get('productId') ?? ''
    if (!productId) return jsonError('productId obrigatorio.')
    const product = await db.product.findUnique({ where: { id: productId } })
    if (!product || (product.sellerId !== user.id && user.role !== 'ADMIN')) {
      return jsonError('Produto nao encontrado.', 404)
    }
    const bumps = await db.orderBump.findMany({
      where: { productId },
      orderBy: { createdAt: 'asc' },
    })
    return Response.json({ bumps })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser()
    const body = (await req.json()) as Record<string, unknown>
    const productId = typeof body.productId === 'string' ? body.productId : ''
    const product = await db.product.findUnique({ where: { id: productId } })
    if (!product || (product.sellerId !== user.id && user.role !== 'ADMIN')) return jsonError('Produto nao encontrado.', 404)

    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 160) : ''
    const priceKz = Math.round(Number(body.priceKz) || 0)
    if (title.length < 2) return jsonError('Titulo do order bump obrigatorio.')
    if (priceKz <= 0) return jsonError('Preco do order bump invalido.')

    // Imagem opcional do bump: URL curta /api/files/<id> (upload por blocos)
    // ou data URL legada. Qualquer outra string e descartada.
    const rawImage = typeof body.imageUrl === 'string' ? body.imageUrl : null
    const imageUrl = rawImage
      ? rawImage.startsWith('/api/files/')
        ? rawImage.slice(0, 300)
        : rawImage.startsWith('data:')
          ? rawImage.slice(0, 7_000_000)
          : null
      : null

    const bump = await db.orderBump.create({
      data: {
        productId,
        title,
        description: typeof body.description === 'string' ? body.description.trim().slice(0, 600) : null,
        imageUrl,
        priceKz,
        active: body.active === undefined ? true : Boolean(body.active),
      },
    })
    return Response.json({ ok: true, bump })
  } catch (err) {
    return handleRouteError(err)
  }
}
