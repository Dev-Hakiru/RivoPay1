// RIVO demo seed — run with: bun prisma/seed.ts
import { PrismaClient } from '@prisma/client'
import { randomBytes, scryptSync } from 'crypto'

const db = new PrismaClient()

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${hash}`
}

function svgDataUrl(label: string, c1: string, c2: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="320" height="180" fill="#000"/><rect width="320" height="180" fill="url(#g)" opacity="0.85"/><text x="50%" y="52%" font-family="Arial" font-size="17" font-weight="bold" fill="#fff" text-anchor="middle">${label}</text></svg>`
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
}

function proofDataUrl(vendor: string, amount: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="220"><rect width="360" height="220" fill="#fff"/><rect width="360" height="40" fill="#ef233c"/><text x="16" y="26" font-family="Arial" font-size="14" font-weight="bold" fill="#fff">Comprovativo ${vendor}</text><text x="16" y="80" font-family="Arial" font-size="13" fill="#111">Entidade: 0045</text><text x="16" y="104" font-family="Arial" font-size="13" fill="#111">Referencia: 912345678</text><text x="16" y="128" font-family="Arial" font-size="13" fill="#111">Valor: ${amount} Kz</text><text x="16" y="152" font-family="Arial" font-size="12" fill="#666">Estado: Pago - Multicaixa</text><text x="16" y="196" font-family="Arial" font-size="10" fill="#999">Documento gerado para demonstracao</text></svg>`
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
}

const daysAgo = (n: number, hour = 12) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  d.setHours(hour, Math.floor(Math.random() * 59), 0, 0)
  return d
}

async function main() {
  console.log('Limpando base...')
  await db.auditLog.deleteMany()
  await db.notification.deleteMany()
  await db.webhook.deleteMany()
  await db.subscriptionPayment.deleteMany()
  await db.subscription.deleteMany()
  await db.order.deleteMany()
  await db.orderBump.deleteMany()
  await db.product.deleteMany()
  await db.integration.deleteMany()
  await db.session.deleteMany()
  await db.user.deleteMany()

  console.log('Criando contas...')
  const admin = await db.user.create({
    data: {
      name: 'Equipa RIVO',
      email: 'admin@rivo.ao',
      phone: '+244 923 000 001',
      passwordHash: hashPassword('admin1234'),
      role: 'ADMIN',
    },
  })

  const producer = await db.user.create({
    data: {
      name: 'Ana Domingos',
      email: 'demo@rivo.ao',
      phone: '+244 923 111 222',
      passwordHash: hashPassword('demo1234'),
      role: 'PRODUCER',
      subscription: {
        create: {
          plan: 'PRO',
          status: 'ACTIVE',
          startedAt: daysAgo(12),
          expiresAt: new Date(Date.now() + 18 * 24 * 3600 * 1000),
        },
      },
    },
  })

  const trialSeller = await db.user.create({
    data: {
      name: 'Carlos Miguel',
      email: 'carlos@rivo.ao',
      phone: '+244 924 555 666',
      passwordHash: hashPassword('carlos1234'),
      role: 'PRODUCER',
      subscription: {
        create: {
          plan: 'TRIAL',
          status: 'TRIALING',
          startedAt: daysAgo(1),
          expiresAt: new Date(Date.now() + 2 * 24 * 3600 * 1000),
        },
      },
    },
  })

  console.log('Integracoes do produtor demo...')
  await db.integration.createMany({
    data: [
      { userId: producer.id, provider: 'PAYPAY', accountName: 'Ana Domingos', entity: '0045', active: true },
      { userId: producer.id, provider: 'EKWANZA', entity: '00100', active: true },
      { userId: producer.id, provider: 'MULTICAIXA', accountName: '+244 923 111 222', active: true },
      { userId: producer.id, provider: 'META_PIXEL', pixelId: '112233445566778', active: true },
      { userId: producer.id, provider: 'UTMIFY', accessToken: 'demo-token', active: true },
    ],
  })

  console.log('Produtos...')
  const ebook = await db.product.create({
    data: {
      sellerId: producer.id,
      title: 'Ebook: Vendas pelo WhatsApp',
      headline: 'O metodo completo para fechar vendas pelo WhatsApp todos os dias',
      description:
        'Guia pratico com scripts, sequencias de follow-up e modelos de oferta. Aprende a transformar conversas em vendas aprovadas sem investir em ferramentas caras.',
      category: 'Ebook',
      productType: 'EBOOK',
      priceKz: 7500,
      promoPriceKz: 5000,
      coverUrl: svgDataUrl('Ebook Vendas WhatsApp', '#ef233c', '#7f1d1d'),
      bannerUrl: svgDataUrl('Checkout: Vendas pelo WhatsApp', '#1a0505', '#ef233c'),
      fileUrl: svgDataUrl('DOWNLOAD: ebook-vendas.pdf', '#111111', '#333333'),
      fileName: 'ebook-vendas.pdf',
      active: true,
    },
  })

  const curso = await db.product.create({
    data: {
      sellerId: producer.id,
      title: 'Curso Completo de Trafego Pago',
      headline: 'Meta Ads do zero ao primeiro milhao de Kz em vendas',
      description:
        'Curso em video com 8 modulos: instalacao de pixel, campanhas, criativos, metricas e escala. Inclui comunidade e planilhas de calculo.',
      category: 'Curso',
      productType: 'COURSE',
      priceKz: 25000,
      promoPriceKz: 19500,
      coverUrl: svgDataUrl('Curso Trafego Pago', '#b91c1c', '#000000'),
      fileUrl: svgDataUrl('AREA DE MEMBROS: acesso', '#111111', '#333333'),
      fileName: 'acesso-curso.pdf',
      active: true,
    },
  })

  const mentoria = await db.product.create({
    data: {
      sellerId: producer.id,
      title: 'Mentoria Individual de Negocios Digitais',
      headline: '4 sessoes 1-a-1 para estruturar o teu negocio digital',
      description:
        'Mentoria individual com plano de accao personalizado. Inclui analise da tua oferta, precos e estrategia de trafego.',
      category: 'Mentoria',
      productType: 'MENTORSHIP',
      priceKz: 45000,
      coverUrl: svgDataUrl('Mentoria 1-a-1', '#450a0a', '#ef233c'),
      deliveryLink: 'https://calendly.com/rivo-demo/mentoria',
      active: true,
    },
  })

  const produtoTrial = await db.product.create({
    data: {
      sellerId: trialSeller.id,
      title: 'Pack de Templates para Reels',
      headline: '150 templates editaveis para crescer no Instagram',
      description: 'Templates em Canva prontos a editar com guia de uso.',
      category: 'Template',
      productType: 'OTHER',
      priceKz: 3500,
      coverUrl: svgDataUrl('Pack Templates Reels', '#ef233c', '#111111'),
      active: true,
    },
  })

  console.log('Order bumps...')
  await db.orderBump.createMany({
    data: [
      {
        productId: ebook.id,
        title: 'Pack de Scripts Prontos',
        description: '40 scripts de abordagem e follow-up prontos a copiar.',
        priceKz: 2500,
        active: true,
      },
      {
        productId: ebook.id,
        title: 'Planilha de Metricas',
        description: 'Controlo de conversoes por dia e por canal.',
        priceKz: 1500,
        active: true,
      },
      {
        productId: curso.id,
        title: 'Sessao de Perguntas (1h)',
        description: 'Uma sessao em grupo para resolver duvidas.',
        priceKz: 6000,
        active: true,
      },
    ],
  })

  console.log('Encomendas (ultimos 30 dias)...')
  const buyers = [
    { name: 'Joao Silva', email: 'joao.silva@mail.ao', phone: '+244 925 100 100' },
    { name: 'Maria Costa', email: 'maria.costa@mail.ao', phone: '+244 926 200 200' },
    { name: 'Pedro Nunes', email: 'pedro.nunes@mail.ao', phone: '+244 927 300 300' },
    { name: 'Luisa Fernandes', email: 'luisa.f@mail.ao', phone: '+244 928 400 400' },
    { name: 'Helder Braz', email: 'helder.braz@mail.ao', phone: '+244 929 500 500' },
    { name: 'Sofia Neto', email: 'sofia.neto@mail.ao', phone: '+244 930 600 600' },
  ]
  const utmSets = [
    { utmSource: 'facebook', utmMedium: 'cpc', utmCampaign: 'lancamento-ebook', utmContent: 'video-1', utmTerm: '', srcParam: 'fb', sckParam: '' },
    { utmSource: 'instagram', utmMedium: 'bio', utmCampaign: 'organico', utmContent: '', utmTerm: '', srcParam: '', sckParam: 'stories' },
    { utmSource: 'google', utmMedium: 'cpc', utmCampaign: 'curso-trafego', utmContent: 'anuncio-a', utmTerm: 'curso trafego angola', srcParam: '', sckParam: '' },
    {},
  ]

  const plan: Array<{
    product: { id: string; price: number; bumps: number[] }
    day: number
    buyer: (typeof buyers)[number]
    status: string
    provider: string
    utm: number
    exit?: boolean
  }> = [
    { product: { id: ebook.id, price: 5000, bumps: [2500] }, day: 1, buyer: buyers[0], status: 'APPROVED', provider: 'PAYPAY', utm: 0 },
    { product: { id: curso.id, price: 19500, bumps: [6000] }, day: 2, buyer: buyers[1], status: 'APPROVED', provider: 'PAYPAY', utm: 2 },
    { product: { id: ebook.id, price: 2500, bumps: [] }, day: 3, buyer: buyers[2], status: 'APPROVED', provider: 'MULTICAIXA', utm: 1 },
    { product: { id: mentoria.id, price: 45000, bumps: [] }, day: 4, buyer: buyers[3], status: 'APPROVED', provider: 'EKWANZA', utm: 0 },
    { product: { id: ebook.id, price: 5000, bumps: [2500, 1500] }, day: 5, buyer: buyers[4], status: 'APPROVED', provider: 'PAYPAY', utm: 3, exit: true },
    { product: { id: curso.id, price: 19500, bumps: [] }, day: 6, buyer: buyers[5], status: 'APPROVED', provider: 'PAYPAY', utm: 2 },
    { product: { id: ebook.id, price: 5000, bumps: [] }, day: 8, buyer: buyers[1], status: 'APPROVED', provider: 'MULTICAIXA', utm: 1 },
    { product: { id: curso.id, price: 19500, bumps: [6000] }, day: 9, buyer: buyers[2], status: 'APPROVED', provider: 'PAYPAY', utm: 0 },
    { product: { id: ebook.id, price: 5000, bumps: [1500] }, day: 11, buyer: buyers[3], status: 'APPROVED', provider: 'EKWANZA', utm: 1 },
    { product: { id: mentoria.id, price: 45000, bumps: [] }, day: 13, buyer: buyers[4], status: 'APPROVED', provider: 'PAYPAY', utm: 0 },
    { product: { id: ebook.id, price: 5000, bumps: [] }, day: 15, buyer: buyers[5], status: 'APPROVED', provider: 'PAYPAY', utm: 3, exit: true },
    { product: { id: curso.id, price: 19500, bumps: [] }, day: 17, buyer: buyers[0], status: 'APPROVED', provider: 'MULTICAIXA', utm: 2 },
    { product: { id: ebook.id, price: 5000, bumps: [2500] }, day: 19, buyer: buyers[1], status: 'APPROVED', provider: 'PAYPAY', utm: 0 },
    { product: { id: curso.id, price: 19500, bumps: [6000] }, day: 21, buyer: buyers[3], status: 'APPROVED', provider: 'PAYPAY', utm: 2 },
    { product: { id: ebook.id, price: 5000, bumps: [] }, day: 23, buyer: buyers[4], status: 'APPROVED', provider: 'EKWANZA', utm: 1 },
    { product: { id: ebook.id, price: 5000, bumps: [2500] }, day: 24, buyer: buyers[5], status: 'PROOF_SENT', provider: 'PAYPAY', utm: 0 },
    { product: { id: curso.id, price: 19500, bumps: [] }, day: 25, buyer: buyers[2], status: 'PROOF_SENT', provider: 'PAYPAY', utm: 2 },
    { product: { id: mentoria.id, price: 45000, bumps: [] }, day: 26, buyer: buyers[0], status: 'PENDING', provider: 'PAYPAY', utm: 0 },
    { product: { id: ebook.id, price: 5000, bumps: [] }, day: 27, buyer: buyers[1], status: 'REJECTED', provider: 'MULTICAIXA', utm: 1 },
    { product: { id: produtoTrial.id, price: 3500, bumps: [] }, day: 2, buyer: buyers[3], status: 'PROOF_SENT', provider: 'PAYPAY', utm: 1 },
  ]

  let number = 1
  for (const item of plan) {
    const product = await db.product.findUnique({ where: { id: item.product.id } })
    if (!product) continue
    const discountKz = item.exit ? Math.ceil(item.product.price * 0.5) : 0
    const productKz = item.product.price - discountKz
    const bumpKz = item.product.bumps.reduce((a, b) => a + b, 0)
    const utm = utmSets[item.utm] ?? {}
    const createdAt = daysAgo(item.day, 9 + ((number * 3) % 9))
    const entity = item.provider === 'EKWANZA' ? '00100' : item.provider === 'MULTICAIXA' ? '0023' : '0045'
    await db.order.create({
      data: {
        number: number++,
        sellerId: product.sellerId,
        productId: product.id,
        buyerName: item.buyer.name,
        buyerEmail: item.buyer.email,
        buyerPhone: item.buyer.phone,
        productKz,
        bumpKz,
        discountKz,
        totalKz: productKz + bumpKz,
        status: item.status,
        provider: item.provider,
        entity,
        reference: String(910000000 + number * 7919).slice(0, 9),
        utmSource: utm.utmSource || null,
        utmMedium: utm.utmMedium || null,
        utmCampaign: utm.utmCampaign || null,
        utmContent: utm.utmContent || null,
        utmTerm: utm.utmTerm || null,
        srcParam: utm.srcParam || null,
        sckParam: utm.sckParam || null,
        createdAt,
        reviewedAt: item.status === 'APPROVED' || item.status === 'REJECTED' ? new Date(createdAt.getTime() + 3 * 3600 * 1000) : null,
        rejectReason: item.status === 'REJECTED' ? 'Nao localizado no extrato Multicaixa.' : null,
        proofUrl: item.status === 'PROOF_SENT' || item.status === 'APPROVED' ? proofDataUrl(item.provider, String(productKz + bumpKz)) : null,
        proofName: item.status === 'PROOF_SENT' || item.status === 'APPROVED' ? 'comprovativo.png' : null,
      },
    })
  }

  console.log('Webhooks por plano...')
  await db.webhook.createMany({
    data: [
      { plan: 'STARTER', url: 'https://hooks.rivo-demo.ao/starter', secret: 'whsec_starter_demo', events: 'order.approved', active: true },
      { plan: 'PRO', url: 'https://hooks.rivo-demo.ao/pro', secret: 'whsec_pro_demo', events: 'order.approved,subscription.approved', active: true },
      { plan: 'BUSINESS', url: 'https://hooks.rivo-demo.ao/business', secret: 'whsec_business_demo', events: 'order.approved,order.rejected,subscription.approved', active: false },
    ],
  })

  console.log('Pagamento de assinatura pendente (Carlos, plano Starter)...')
  await db.subscriptionPayment.create({
    data: {
      userId: trialSeller.id,
      plan: 'STARTER',
      amountKz: 5000,
      provider: 'PAYPAY',
      entity: '00100',
      reference: '887766554',
      proofName: 'comprovativo-starter.png',
      proofUrl: proofDataUrl('PayPay', '5000'),
      status: 'PENDING',
      createdAt: daysAgo(0, 8),
    },
  })

  console.log('Historico de assinatura paga (Ana, plano Pro)...')
  await db.subscriptionPayment.create({
    data: {
      userId: producer.id,
      plan: 'PRO',
      amountKz: 12500,
      provider: 'PAYPAY',
      entity: '00100',
      reference: '554433221',
      proofName: 'comprovativo-pro.png',
      proofUrl: proofDataUrl('PayPay', '12500'),
      status: 'APPROVED',
      createdAt: daysAgo(12, 10),
      reviewedAt: daysAgo(12, 14),
    },
  })

  console.log('Notificacoes...')
  await db.notification.createMany({
    data: [
      { userId: producer.id, title: 'Bem-vinda de volta, Ana', body: 'Tens comprovativos por aprovar nas tuas vendas. Confere o extrato PayPay.', kind: 'INFO', read: false, createdAt: daysAgo(1) },
      { userId: producer.id, title: 'Nova encomenda #16', body: 'Maria Costa registou uma encomenda. Aguarda comprovativo.', kind: 'ORDER', read: false, createdAt: daysAgo(1, 15) },
      { userId: admin.id, title: 'Comprovativo de assinatura enviado', body: 'Carlos Miguel (carlos@rivo.ao) enviou comprovativo para o plano STARTER. Verifica e activa.', kind: 'SUBSCRIPTION', read: false, createdAt: daysAgo(0, 8) },
      { userId: admin.id, title: 'Relatorio semanal pronto', body: 'A receita dos planos RIVO cresceu esta semana. Consulta os relatorios.', kind: 'INFO', read: true, createdAt: daysAgo(3) },
    ],
  })

  console.log('Auditoria inicial...')
  await db.auditLog.createMany({
    data: [
      { actorId: admin.id, action: 'subscription.manual_activate', meta: JSON.stringify({ userId: producer.id, plan: 'PRO' }), createdAt: daysAgo(12) },
      { actorId: admin.id, action: 'webhook.test', meta: JSON.stringify({ plan: 'PRO' }), createdAt: daysAgo(5) },
    ],
  })

  console.log('Seed concluido:')
  console.log('  admin@rivo.ao / admin1234 (ADMIN)')
  console.log('  demo@rivo.ao / demo1234 (PRODUCER, plano Pro)')
  console.log('  carlos@rivo.ao / carlos1234 (PRODUCER, trial)')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
