import { db } from '@/lib/db'
import { requireAdmin, handleRouteError } from '@/lib/session'

// Admin: every product on the platform, across all sellers.
export async function GET() {
  try {
    await requireAdmin()
    const products = await db.product.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        seller: { select: { name: true, email: true } },
        _count: { select: { bumps: true, orders: true } },
      },
      take: 500,
    })
    return Response.json({
      products: products.map((p) => ({
        id: p.id,
        sellerId: p.sellerId,
        sellerName: p.seller.name,
        sellerEmail: p.seller.email,
        title: p.title,
        category: p.category,
        productType: p.productType,
        priceKz: p.priceKz,
        promoPriceKz: p.promoPriceKz,
        coverUrl: p.coverUrl,
        active: p.active,
        slug: p.slug,
        createdAt: p.createdAt,
        _count: p._count,
      })),
    })
  } catch (err) {
    return handleRouteError(err)
  }
}
