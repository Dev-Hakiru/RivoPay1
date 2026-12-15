import { db } from '@/lib/db'
import { requireUser, handleRouteError, jsonError } from '@/lib/session'

type Ctx = { params: Promise<{ id: string }> }

// Public: checkout page fetches product + bumps + seller info.
// Accepts both the raw id and the pretty slug (?p=<slug>).
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params
    let product = await db.product.findUnique({
      where: { id },
      include: {
        seller: {
          select: { name: true },
        },
        bumps: { where: { active: true }, orderBy: { createdAt: 'asc' } },
      },
    })
    if (!product) {
      product = await db.product.findUnique({
        where: { slug: id },
        include: {
          seller: {
            select: { name: true },
          },
          bumps: { where: { active: true }, orderBy: { createdAt: 'asc' } },
        },
      })
    }
    if (!product || !product.active) {
      return jsonError('Este produto nao esta disponivel ou o link ja nao e valido.', 404)
    }
    const pixel = await db.integration.findFirst({
      where: { userId: product.sellerId, provider: 'META_PIXEL', active: true },
      select: { pixelId: true },
    })
    const utmify = await db.integration.findFirst({
      where: { userId: product.sellerId, provider: 'UTMIFY', active: true },
      select: { accessToken: true },
    })
    // Metodos de pagamento activos do produtor (Integracoes tab). Linha
    // inexistente = activo por defeito; o checkout so oferece os activos.
    const methodRows = await db.integration.findMany({
      where: { userId: product.sellerId, provider: { in: ['PAYPAY', 'EKWANZA'] } },
      select: { provider: true, active: true },
    })
    const methods = { paypay: true, ekwanza: true }
    for (const row of methodRows) {
      if (row.provider === 'PAYPAY') methods.paypay = row.active
      if (row.provider === 'EKWANZA') methods.ekwanza = row.active
    }
    return Response.json({
      product: {
        id: product.id,
        title: product.title,
        headline: product.headline,
        description: product.description,
        category: product.category,
        productType: product.productType,
        priceKz: product.priceKz,
        promoPriceKz: product.promoPriceKz,
        coverUrl: product.coverUrl,
        bannerUrl: product.bannerUrl,
        checkoutHeadline: product.checkoutHeadline,
        checkoutSubtext: product.checkoutSubtext,
        countdownEnabled: product.countdownEnabled,
        countdownMinutes: product.countdownMinutes,
        countdownBgColor: product.countdownBgColor,
        countdownTextColor: product.countdownTextColor,
        exitOfferEnabled: product.exitOfferEnabled,
        exitOfferTitle: product.exitOfferTitle,
        exitOfferText: product.exitOfferText,
        socialProofEnabled: product.socialProofEnabled,
        socialProofNames: product.socialProofNames,
        showBumps: product.showBumps,
        badgeText: product.badgeText,
        guaranteeText: product.guaranteeText,
        paypayReference: product.paypayReference,
        ekwanzaReference: product.ekwanzaReference,
        sellerName: product.seller.name,
      },
      bumps: product.bumps.map((b) => ({ id: b.id, title: b.title, description: b.description, priceKz: b.priceKz, imageUrl: b.imageUrl })),
      pixelId: pixel?.pixelId ?? null,
      utmifyActive: Boolean(utmify?.accessToken),
      methods,
    })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const user = await requireUser()
    const { id } = await params
    const product = await db.product.findUnique({ where: { id } })
    if (!product) return jsonError('Produto nao encontrado.', 404)
    if (product.sellerId !== user.id && user.role !== 'ADMIN') return jsonError('Sem permissao.', 403)

    const body = (await req.json()) as Record<string, unknown>
    const data: Record<string, unknown> = {}
    if (typeof body.title === 'string' && body.title.trim().length >= 3) data.title = body.title.trim().slice(0, 160)
    if (typeof body.headline === 'string') data.headline = body.headline.trim().slice(0, 160) || null
    if (typeof body.description === 'string') data.description = body.description.trim().slice(0, 4000) || null
    if (typeof body.category === 'string') data.category = body.category.trim().slice(0, 60) || 'Infoproduto'
    if (typeof body.productType === 'string') data.productType = body.productType.trim().slice(0, 30) || 'OTHER'
    if (body.priceKz !== undefined) {
      const p = Math.round(Number(body.priceKz) || 0)
      if (p <= 0) return jsonError('Preco invalido.')
      data.priceKz = p
    }
    if (body.promoPriceKz !== undefined) {
      const p = body.promoPriceKz === null ? null : Number(body.promoPriceKz)
      data.promoPriceKz = p && p > 0 ? Math.round(p) : null
    }
    if (typeof body.coverUrl === 'string' || body.coverUrl === null) {
      const v = body.coverUrl
      data.coverUrl = typeof v === 'string' && v ? (v.startsWith('/api/files/') ? v.slice(0, 300) : v.startsWith('data:') ? v.slice(0, 7_000_000) : null) : null
    }
    if (typeof body.bannerUrl === 'string' || body.bannerUrl === null) {
      const v = body.bannerUrl
      data.bannerUrl = typeof v === 'string' && v ? (v.startsWith('/api/files/') ? v.slice(0, 300) : v.startsWith('data:') ? v.slice(0, 7_000_000) : null) : null
    }
    if (typeof body.fileUrl === 'string' || body.fileUrl === null) {
      const v = body.fileUrl
      if (typeof v === 'string' && v.startsWith('data:') && v.length > 70_000_000) {
        return jsonError('O ficheiro nao pode exceder 50 MB.')
      }
      data.fileUrl = typeof v === 'string' && v ? (v.startsWith('/api/files/') ? v.slice(0, 300) : v.startsWith('data:') ? v : null) : null
    }
    if (typeof body.fileName === 'string') data.fileName = body.fileName.trim().slice(0, 200) || null
    if (typeof body.deliveryLink === 'string' || body.deliveryLink === null) {
      const raw = typeof body.deliveryLink === 'string' ? body.deliveryLink.trim() : ''
      let link: string | null = null
      if (raw) {
        link = /^https?:\/\//i.test(raw) ? raw : `https://${raw.replace(/^\/+/, '')}`
        if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(link)) {
          return jsonError('Link de entrega invalido. Exemplo: https://drive.google.com/file/...')
        }
      }
      data.deliveryLink = link
    }
    if (typeof body.checkoutHeadline === 'string') data.checkoutHeadline = body.checkoutHeadline.trim().slice(0, 160) || null
    if (typeof body.checkoutSubtext === 'string') data.checkoutSubtext = body.checkoutSubtext.trim().slice(0, 300) || null
    if (typeof body.paypayReference === 'string' || body.paypayReference === null) {
      data.paypayReference = typeof body.paypayReference === 'string' ? body.paypayReference.trim().slice(0, 20) || null : null
    }
    if (typeof body.ekwanzaReference === 'string' || body.ekwanzaReference === null) {
      data.ekwanzaReference = typeof body.ekwanzaReference === 'string' ? body.ekwanzaReference.trim().slice(0, 20) || null : null
    }
    if (body.countdownEnabled !== undefined) data.countdownEnabled = Boolean(body.countdownEnabled)
    if (body.countdownMinutes !== undefined) {
      const m = Math.round(Number(body.countdownMinutes) || 15)
      data.countdownMinutes = Math.min(180, Math.max(3, m || 15))
    }
    // Cores da faixa do countdown: apenas hex #rrggbb (valor invalido volta a null).
    const hexColor = (v: unknown): string | null => {
      const t = typeof v === 'string' ? v.trim().toLowerCase() : ''
      return /^#[0-9a-f]{6}$/.test(t) ? t : null
    }
    if (body.countdownBgColor !== undefined) data.countdownBgColor = hexColor(body.countdownBgColor)
    if (body.countdownTextColor !== undefined) data.countdownTextColor = hexColor(body.countdownTextColor)
    // Pop-up de desconto na saida: opcional e desligado por defeito (o automatico foi removido).
    if (body.exitOfferEnabled !== undefined) data.exitOfferEnabled = Boolean(body.exitOfferEnabled)
    if (typeof body.exitOfferTitle === 'string') data.exitOfferTitle = body.exitOfferTitle.trim().slice(0, 120) || null
    if (typeof body.exitOfferText === 'string') data.exitOfferText = body.exitOfferText.trim().slice(0, 200) || null
    // Prova social: nomes separados por virgula (vazio = lista padrao).
    if (body.socialProofEnabled !== undefined) data.socialProofEnabled = Boolean(body.socialProofEnabled)
    if (typeof body.socialProofNames === 'string') data.socialProofNames = body.socialProofNames.trim().slice(0, 2000) || null
    if (body.showBumps !== undefined) data.showBumps = Boolean(body.showBumps)
    if (typeof body.badgeText === 'string') data.badgeText = body.badgeText.trim().slice(0, 80) || null
    if (typeof body.guaranteeText === 'string') data.guaranteeText = body.guaranteeText.trim().slice(0, 160) || null
    if (body.active !== undefined) data.active = Boolean(body.active)

    const updated = await db.product.update({ where: { id }, data })
    return Response.json({ ok: true, product: updated })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const user = await requireUser()
    const { id } = await params
    const product = await db.product.findUnique({ where: { id } })
    if (!product) return jsonError('Produto nao encontrado.', 404)
    if (product.sellerId !== user.id && user.role !== 'ADMIN') return jsonError('Sem permissao.', 403)
    try {
      await db.product.delete({ where: { id } })
    } catch (err) {
      // P2003 = violacao de chave estrangeira (Order_productId_fkey): o produto
      // tem encomendas no historico e apagar quebraria essas referencias. Em vez
      // de um 500 opaco, responde 409 com instrucao clara — desactivar em vez de
      // eliminar preserva o historico de vendas. Ocorrido em producao (Vercel)
      // a 2026-12-12 como PrismaClientKnownRequestError sem tratamento.
      if ((err as { code?: string } | null)?.code === 'P2003') {
        return jsonError(
          'Este produto tem encomendas no historico e nao pode ser eliminado. Desactiva-o para o esconder da loja e do checkout.',
          409,
        )
      }
      throw err
    }
    return Response.json({ ok: true })
  } catch (err) {
    return handleRouteError(err)
  }
}
