import { NextRequest } from "next/server";
import { db } from "@/lib/auth";
import { err, fireWebhooks, formatKz, generateOrderNumber, notify, ok } from "@/lib/api";
import { num, readJson, str } from "@/lib/body";
import { PAYMENT_METHOD_TYPES, paymentEntity, paymentEntityName } from "@/lib/payment-catalog";

// GET público: dados do produto para a página de checkout
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;

  const product = await db.product.findUnique({
    where: { slug },
    include: {
      bumps: { where: { active: true }, orderBy: { createdAt: "asc" } },
      owner: { select: { id: true, name: true } },
    },
  });
  if (!product || product.status === "PAUSED") {
    return err("Produto não disponível", 404);
  }

  const paymentMethods = await db.paymentMethod.findMany({
    where: { userId: product.ownerId, active: true, type: { in: PAYMENT_METHOD_TYPES } },
    orderBy: { createdAt: "asc" },
  });

  // Tracking de visita à página de checkout (com UTMs se existirem)
  const utmSource = req.nextUrl.searchParams.get("utm_source");
  const utmMedium = req.nextUrl.searchParams.get("utm_medium");
  try {
    await db.trackingEvent.create({
      data: {
        productId: product.id,
        event: "PageView",
        utmSource: utmSource || null,
        utmMedium: utmMedium || null,
      },
    });
  } catch {
    // tracking não deve bloquear o checkout
  }

  return ok({
    data: {
      product: {
        id: product.id,
        name: product.name,
        description: product.description,
        type: product.type,
        price: product.price,
        slug: product.slug,
        image: product.image,
        headline: product.headline,
        checkoutColor: product.checkoutColor,
        checkoutConfig: product.checkoutConfig,
        accessType: product.accessType,
        deliveryNote: product.deliveryNote,
        pixelId: product.pixelId,
        utmifyEnabled: product.utmifyEnabled,
        ownerName: product.owner.name,
      },
      bumps: product.bumps
        .filter((b) => b.kind === "BUMP")
        .map((b) => ({
          id: b.id,
          title: b.title,
          description: b.description,
          price: b.price,
        })),
      paymentMethods: paymentMethods.map((m) => ({
        id: m.id,
        type: m.type,
        accountName: m.accountName,
        accountNumber: m.accountNumber,
        instructions: m.instructions,
      })),
      sellerName: product.owner.name,
    },
  });
}

// POST público: cria a encomenda
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;

  const body = await readJson(req);
  if (!body) return err("Dados inválidos");

  const name = str(body.name);
  const email = str(body.email).toLowerCase();
  const phone = str(body.phone);
  const paymentMethod = str(body.paymentMethod).toUpperCase();

  if (!name) return err("Nome é obrigatório");
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err("Email inválido");
  // Telefone é opcional: o produtor decide se o checkout pede telefone
  if (!paymentMethod || !PAYMENT_METHOD_TYPES.includes(paymentMethod)) {
    return err("Método de pagamento indisponível", 400);
  }

  const product = await db.product.findUnique({ where: { slug } });
  if (!product || product.status !== "ACTIVE") {
    return err("Produto não disponível", 404);
  }

  const method = await db.paymentMethod.findFirst({
    where: { userId: product.ownerId, type: paymentMethod, active: true },
  });
  if (!method) return err("Método de pagamento indisponível", 400);

  // A referência de pagamento é o número que o produtor adicionou.
  // A entidade é fixa por carteira (PayPay 10116 · Unitel Money 00930).
  const reference = method.accountNumber.trim();
  if (!reference) {
    return err("Este método de pagamento ainda não tem referência configurada", 400);
  }
  const entity = paymentEntity(paymentMethod);

  // Upsert de cliente (por email + dono)
  let customer = await db.customer.findFirst({
    where: { ownerId: product.ownerId, email },
  });
  if (customer) {
    customer = await db.customer.update({
      where: { id: customer.id },
      data: { name, phone },
    });
  } else {
    customer = await db.customer.create({
      data: { ownerId: product.ownerId, name, email, phone },
    });
  }

  // Order bumps (multi-seleção, como no checkout KuboPay): valida produto e estado ativo;
  // apenas ofertas do tipo BUMP. Aceita `bumpIds` (novo) e `bumpId` (compatibilidade).
  const requestedBumpIds = Array.isArray(body.bumpIds)
    ? body.bumpIds.map((b: unknown) => str(b)).filter(Boolean)
    : body.bumpId
      ? [str(body.bumpId)]
      : [];
  const uniqueBumpIds = [...new Set(requestedBumpIds)].slice(0, 10);

  let firstBumpId: string | null = null;
  let bumpAmount = 0;
  if (uniqueBumpIds.length > 0) {
    const bumps = await db.orderBump.findMany({
      where: { id: { in: uniqueBumpIds }, productId: product.id, active: true, kind: "BUMP" },
    });
    if (bumps.length !== uniqueBumpIds.length) {
      return err("Order bump indisponível", 400);
    }
    firstBumpId = bumps[0]?.id ?? null;
    bumpAmount = bumps.reduce((sum, b) => sum + b.price, 0);
  }

  const amount = product.price;
  const total = amount + bumpAmount;

  const order = await db.order.create({
    data: {
      orderNumber: generateOrderNumber(),
      productId: product.id,
      customerId: customer.id,
      ownerId: product.ownerId,
      amount,
      bumpId: firstBumpId,
      bumpAmount,
      bumpIdsJson: uniqueBumpIds.length > 0 ? JSON.stringify(uniqueBumpIds) : null,
      total,
      status: "AWAITING_PAYMENT",
      paymentMethod,
      reference,
      customData:
        body.customData && typeof body.customData === "object" && !Array.isArray(body.customData)
          ? JSON.stringify(body.customData)
          : null,
      utmSource: str(body.utmSource) || null,
      utmMedium: str(body.utmMedium) || null,
      utmCampaign: str(body.utmCampaign) || null,
      utmContent: str(body.utmContent) || null,
      utmTerm: str(body.utmTerm) || null,
    },
  });

  // Tracking: InitiateCheckout + Purchase associados à encomenda
  try {
    await db.trackingEvent.createMany({
      data: [
        {
          productId: product.id,
          event: "InitiateCheckout",
          orderId: order.id,
          utmSource: order.utmSource,
          utmMedium: order.utmMedium,
        },
        {
          productId: product.id,
          event: "Purchase",
          orderId: order.id,
          utmSource: order.utmSource,
          utmMedium: order.utmMedium,
        },
      ],
    });
  } catch {
    // tracking não deve bloquear o checkout
  }

  await notify(
    product.ownerId,
    `Nova encomenda ${order.orderNumber}`,
    `${name} iniciou a compra de ${product.name} (${formatKz(total)} Kz) via ${paymentMethod}. Referência ${reference}. Aguarda pagamento.`,
    "ORDER"
  );

  await fireWebhooks(product.ownerId, "order.created", {
    orderNumber: order.orderNumber,
    total,
    product: product.name,
    customer: email,
    reference: order.reference,
  });

  return ok(
    {
      order: {
        orderNumber: order.orderNumber,
        reference,
        entity,
        entityName: paymentEntityName(paymentMethod),
        total,
        amount,
        bumpAmount,
        paymentMethod,
        instructions: method.instructions || "",
        accountName: method.accountName,
        accountNumber: method.accountNumber,
        type: method.type,
      },
    },
    { status: 201 }
  );
}