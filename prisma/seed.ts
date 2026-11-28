import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const adminPass = await bcrypt.hash("Admin@2026!", 10);
  const prodPass = await bcrypt.hash("Demo@2026!", 10);

  const admin = await prisma.user.upsert({
    where: { email: "admin@rivo.ao" },
    update: {},
    create: {
      name: "Administrador RIVO",
      email: "admin@rivo.ao",
      password: adminPass,
      role: "ADMIN",
      plan: "BUSINESS",
      planExpiresAt: new Date(Date.now() + 365 * 24 * 3600 * 1000),
      phone: "+244 923 000 000",
    },
  });

  const producer = await prisma.user.upsert({
    where: { email: "vendedor@rivo.ao" },
    update: {},
    create: {
      name: "Kelson Manuel",
      email: "vendedor@rivo.ao",
      password: prodPass,
      role: "PRODUCER",
      plan: "PRO",
      planExpiresAt: new Date(Date.now() + 30 * 24 * 3600 * 1000),
      phone: "+244 923 456 789",
      bio: "Produtor de ebooks e cursos sobre negócios digitais em Angola.",
    },
  });

  await prisma.paymentMethod.upsert({
    where: { id: "pm-demo-paypay" },
    update: {},
    create: {
      id: "pm-demo-paypay",
      userId: producer.id,
      type: "PAYPAY",
      accountName: "Kelson Manuel",
      accountNumber: "923456789",
      instructions: "Abre a app PayPay, escolhe 'Pagar por Referência', insere a referência e o valor.",
    },
  });

  await prisma.paymentMethod.upsert({
    where: { id: "pm-demo-ekwanza" },
    update: {},
    create: {
      id: "pm-demo-ekwanza",
      userId: producer.id,
      type: "EKWANZA",
      accountName: "Kelson Manuel",
      accountNumber: "0023478596BAO",
      instructions: "Na app E-Kwanza, escolhe 'Pagamento por Referência' e confirma o valor.",
    },
  });

  const ebook = await prisma.product.upsert({
    where: { slug: "ebook-marketing-digital-angola" },
    update: {},
    create: {
      ownerId: producer.id,
      name: "Ebook: Marketing Digital em Angola",
      description:
        "Um guia completo com 120 páginas sobre como vender online em Angola: tráfego pago, WhatsApp, PayPay, copywriting e construção de audiência local.",
      type: "EBOOK",
      price: 7500,
      slug: "ebook-marketing-digital-angola",
      headline: "Domina o marketing digital em Angola em 7 dias",
      deliveryNote: "O download fica disponível imediatamente após a confirmação do pagamento.",
      pixelId: "1234567890123456",
      utmifyEnabled: true,
      checkoutColor: "#10B981",
      image: null,
    },
  });

  await prisma.product.upsert({
    where: { slug: "curso-ecommerce-do-zero" },
    update: {},
    create: {
      ownerId: producer.id,
      name: "Curso: E-commerce do Zero",
      description:
        "Curso em vídeo com 32 aulas práticas: como criar a tua loja, negociar com fornecedores, divulgar no Facebook Ads e escalar vendas em Angola.",
      type: "COURSE",
      price: 25000,
      slug: "curso-ecommerce-do-zero",
      headline: "Cria o teu e-commerce em Angola mesmo sem experiência",
      accessType: "MEMBERS",
      deliveryNote: "O acesso à área de membros é liberado após confirmação do pagamento.",
      checkoutColor: "#F59E0B",
    },
  });

  await prisma.orderBump.upsert({
    where: { id: "bump-demo-1" },
    update: {},
    create: {
      id: "bump-demo-1",
      productId: ebook.id,
      title: "Pack de 50 criativos prontos",
      description: "Imagens e vídeos editados para anunciar no Facebook e Instagram.",
      price: 3000,
      active: true,
    },
  });

  const mod1 = await prisma.courseModule.upsert({
    where: { id: "mod-demo-1" },
    update: {},
    create: {
      id: "mod-demo-1",
      productId: ebook.id,
      title: "Módulo 1 — Fundamentos",
      order: 1,
    },
  });
  await prisma.lesson.upsert({
    where: { id: "les-demo-1" },
    update: {},
    create: {
      id: "les-demo-1",
      moduleId: mod1.id,
      title: "Bem-vindo ao curso",
      content: "Nesta aula inicial explicamos como aproveitar o curso ao máximo.",
      type: "TEXT",
      order: 1,
    },
  });

  // demo customers and orders
  const c1 = await prisma.customer.upsert({
    where: { id: "cust-demo-1" },
    update: {},
    create: { id: "cust-demo-1", ownerId: producer.id, name: "Adilson Ferreira", email: "adilson@mail.ao", phone: "+244 912 345 678" },
  });
  const c2 = await prisma.customer.upsert({
    where: { id: "cust-demo-2" },
    update: {},
    create: { id: "cust-demo-2", ownerId: producer.id, name: "Márcia Domingos", email: "marcia@mail.ao", phone: "+244 923 111 222" },
  });
  const c3 = await prisma.customer.upsert({
    where: { id: "cust-demo-3" },
    update: {},
    create: { id: "cust-demo-3", ownerId: producer.id, name: "Nelson Quita", email: "nelson@mail.ao", phone: "+244 934 555 666" },
  });

  await prisma.order.upsert({
    where: { orderNumber: "RIVO-DEMO001" },
    update: {},
    create: {
      orderNumber: "RIVO-DEMO001",
      productId: ebook.id,
      customerId: c1.id,
      ownerId: producer.id,
      amount: 7500,
      total: 7500,
      status: "PAID",
      paymentMethod: "PAYPAY",
      reference: "102938475",
      paidAt: new Date(Date.now() - 3 * 24 * 3600 * 1000),
      utmSource: "facebook",
      utmMedium: "cpc",
      utmCampaign: "ebook-lancamento",
    },
  });
  await prisma.order.upsert({
    where: { orderNumber: "RIVO-DEMO002" },
    update: {},
    create: {
      orderNumber: "RIVO-DEMO002",
      productId: ebook.id,
      customerId: c2.id,
      ownerId: producer.id,
      amount: 7500,
      bumpId: "bump-demo-1",
      bumpAmount: 3000,
      total: 10500,
      status: "IN_REVIEW",
      paymentMethod: "PAYPAY",
      reference: "564738291",
    },
  });
  await prisma.order.upsert({
    where: { orderNumber: "RIVO-DEMO003" },
    update: {},
    create: {
      orderNumber: "RIVO-DEMO003",
      productId: ebook.id,
      customerId: c3.id,
      ownerId: producer.id,
      amount: 7500,
      total: 7500,
      status: "AWAITING_PAYMENT",
      paymentMethod: "EKWANZA",
      reference: "839201745",
    },
  });

  await prisma.notification.createMany({
    data: [
      { userId: producer.id, title: "Nova encomenda em análise", message: "Márcia Domingos enviou o comprovativo da encomenda RIVO-DEMO002.", type: "ORDER" },
      { userId: producer.id, title: "Venda confirmada", message: "Adilson Ferreira comprou Ebook: Marketing Digital em Angola.", type: "SALE" },
      { userId: admin.id, title: "Bem-vindo ao painel RIVO", message: "Gerencia vendedores, encomendas e relatórios num só lugar.", type: "SYSTEM" },
    ],
  });

  console.log("Seed RIVO concluído");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
