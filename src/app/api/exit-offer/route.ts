import { db } from '@/lib/db'
import { jsonError, handleRouteError } from '@/lib/session'

// Server-validated exit-intent offer: fixed 50% discount on the product only.
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { productId?: string }
    const productId = body.productId ?? ''
    const product = await db.product.findUnique({ where: { id: productId } })
    if (!product || !product.active) return jsonError('Oferta indisponivel.', 404)

    const base = product.promoPriceKz && product.promoPriceKz > 0 ? product.promoPriceKz : product.priceKz
    const discountKz = Math.ceil(base * 0.5)

    return Response.json({
      ok: true,
      discountPct: 50,
      baseKz: base,
      priceKz: base - discountKz,
      message: 'O desconto e validado pelo servidor e aplica-se apenas ao produto. Os order bumps mantem o preco normal.',
    })
  } catch (err) {
    return handleRouteError(err)
  }
}
