import { db } from '@/lib/db'
import { requireUser, handleRouteError, jsonError, getFreshSubscription, genSlug } from '@/lib/session'

const MAX_PRODUCTS_TRIAL_STARTER = 10

function str(v: unknown, max = 300): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : ''
}

function dataUrl(v: unknown, maxChars: number): string | null {
  if (typeof v !== 'string' || !v) return null
  // Stored uploads: short server path produced by the chunked uploader.
  if (v.startsWith('/api/files/')) return v.slice(0, 300)
  if (!v.startsWith('data:')) return null
  if (v.length > maxChars) throw new Error('too_large')
  return v.slice(0, maxChars)
}

export async function GET(req: Request) {
  try {
    const user = await requireUser()
    const scopeAll = new URL(req.url).searchParams.get('scope') === 'all' && user.role === 'ADMIN'
    const products = await db.product.findMany({
      where: scopeAll ? {} : { sellerId: user.id },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { bumps: true, orders: true } },
        ...(scopeAll ? { seller: { select: { name: true, email: true } } } : {}),
      },
    })
    return Response.json({
      products: products.map((p) => {
        const { seller, ...rest } = p as typeof p & { seller?: { name: string; email: string } }
        return scopeAll ? { ...rest, sellerName: seller?.name, sellerEmail: seller?.email } : rest
      }),
    })
  } catch (err) {
    return handleRouteError(err)
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser()
    const sub = await getFreshSubscription(user.id)
    if (sub && (sub.status === 'EXPIRED' || sub.status === 'SUSPENDED')) {
      return jsonError('Assinatura expirada ou por activar. Renova para publicar produtos.', 402)
    }
    if (sub && (sub.plan === 'TRIAL' || sub.plan === 'STARTER')) {
      const count = await db.product.count({ where: { sellerId: user.id } })
      if (count >= MAX_PRODUCTS_TRIAL_STARTER) {
        return jsonError(`O teu plano permite ate ${MAX_PRODUCTS_TRIAL_STARTER} produtos. Faz upgrade para Pro.`, 402)
      }
    }

    const body = (await req.json()) as Record<string, unknown>
    const title = str(body.title, 160)
    if (title.length < 3) return jsonError('O titulo do produto e obrigatorio.')
    const priceKz = Math.max(0, Math.round(Number(body.priceKz) || 0))
    if (priceKz <= 0) return jsonError('Define um preco maior que zero.')
    const promoRaw = body.promoPriceKz === null || body.promoPriceKz === undefined ? null : Number(body.promoPriceKz)
    const promoPriceKz = promoRaw && promoRaw > 0 && promoRaw < priceKz ? Math.round(promoRaw) : null

    let coverUrl: string | null = null
    let bannerUrl: string | null = null
    let fileUrl: string | null = null
    try {
      coverUrl = dataUrl(body.coverUrl, 7_000_000)
      bannerUrl = dataUrl(body.bannerUrl, 7_000_000)
      fileUrl = dataUrl(body.fileUrl, 70_000_000)
    } catch {
      return jsonError('Ficheiro demasiado grande. Maximo: capa/banner 5 MB, produto 50 MB.')
    }

    // Producers paste links without the scheme ("drive.google.com/...") — normalise
    // instead of rejecting, then only fail on clearly invalid values.
    const deliveryLinkRaw = str(body.deliveryLink, 500)
    let deliveryLink: string | null = null
    if (deliveryLinkRaw) {
      const withScheme = /^https?:\/\//i.test(deliveryLinkRaw)
        ? deliveryLinkRaw
        : `https://${deliveryLinkRaw.replace(/^\/+/, '')}`
      if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(withScheme)) {
        return jsonError('Link de entrega invalido. Exemplo: https://drive.google.com/file/...')
      }
      deliveryLink = withScheme
    }

    // Payment references are defined manually by the producer per product.
    const paypayReference = str(body.paypayReference, 20) || null
    const ekwanzaReference = str(body.ekwanzaReference, 20) || null

    const countdownMinutesRaw = Math.round(Number(body.countdownMinutes) || 15)
    const countdownMinutes = Math.min(180, Math.max(3, countdownMinutesRaw || 15))

    // Cores da faixa do countdown: apenas hex #rrggbb (qualquer outro valor e ignorado).
    const hexColor = (v: unknown): string | null => {
      const t = typeof v === 'string' ? v.trim().toLowerCase() : ''
      return /^#[0-9a-f]{6}$/.test(t) ? t : null
    }

    let slug: string | null = null
    for (let i = 0; i < 10; i++) {
      const candidate = genSlug()
      const clash = await db.product.findUnique({ where: { slug: candidate }, select: { id: true } })
      if (!clash) {
        slug = candidate
        break
      }
    }

    const product = await db.product.create({
      data: {
        sellerId: user.id,
        title,
        headline: str(body.headline, 160) || null,
        description: str(body.description, 4000) || null,
        category: str(body.category, 60) || 'Infoproduto',
        productType: str(body.productType, 30) || 'OTHER',
        priceKz,
        promoPriceKz,
        coverUrl,
        bannerUrl,
        fileUrl,
        fileName: str(body.fileName, 200) || null,
        deliveryLink,
        checkoutHeadline: str(body.checkoutHeadline, 160) || null,
        checkoutSubtext: str(body.checkoutSubtext, 300) || null,
        paypayReference,
        ekwanzaReference,
        countdownEnabled: body.countdownEnabled === undefined ? true : Boolean(body.countdownEnabled),
        countdownMinutes,
        countdownBgColor: hexColor(body.countdownBgColor),
        countdownTextColor: hexColor(body.countdownTextColor),
        exitOfferEnabled: Boolean(body.exitOfferEnabled),
        exitOfferTitle: str(body.exitOfferTitle, 120) || null,
        exitOfferText: str(body.exitOfferText, 200) || null,
        socialProofEnabled: Boolean(body.socialProofEnabled),
        socialProofNames: str(body.socialProofNames, 2000) || null,
        showBumps: body.showBumps === undefined ? true : Boolean(body.showBumps),
        badgeText: str(body.badgeText, 80) || null,
        guaranteeText: str(body.guaranteeText, 160) || null,
        active: body.active === undefined ? true : Boolean(body.active),
        ...(slug ? { slug } : {}),
      },
    })
    return Response.json({ ok: true, product })
  } catch (err) {
    return handleRouteError(err)
  }
}
