import { db } from '@/lib/db'
import { jsonError, handleRouteError } from '@/lib/session'

type Ctx = { params: Promise<{ id: string }> }

// Delivery endpoint: only usable once the order is APPROVED.
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params
    const order = await db.order.findUnique({
      where: { id },
      include: { product: { select: { title: true, fileUrl: true, fileName: true, deliveryLink: true } } },
    })
    if (!order) return jsonError('Encomenda nao encontrada.', 404)

    if (order.status !== 'APPROVED') {
      return jsonError(
        order.status === 'REJECTED'
          ? 'O pagamento desta encomenda nao foi confirmado. Contacta o vendedor.'
          : 'O pagamento ainda aguarda confirmacao do vendedor. Volta mais tarde a esta pagina.',
        403,
      )
    }

    const hasFile = Boolean(order.product.fileUrl)
    const hasLink = Boolean(order.product.deliveryLink)
    if (!hasFile && !hasLink) {
      return Response.json({
        ok: true,
        delivery: null,
        message: 'Pagamento aprovado. O vendedor ainda nao associou um ficheiro ou link a este produto.',
      })
    }

    // Disk-stored delivery files are private: append the approved order id so
    // /api/files/<name> can authorise this buyer's download.
    let fileUrl: string | null = null
    if (hasFile && order.product.fileUrl) {
      fileUrl = order.product.fileUrl.startsWith('/api/files/')
        ? `${order.product.fileUrl}?order=${order.id}`
        : order.product.fileUrl
    }

    return Response.json({
      ok: true,
      delivery: {
        productTitle: order.product.title,
        fileName: order.product.fileName,
        fileUrl,
        deliveryLink: hasLink ? order.product.deliveryLink : null,
      },
    })
  } catch (err) {
    return handleRouteError(err)
  }
}
