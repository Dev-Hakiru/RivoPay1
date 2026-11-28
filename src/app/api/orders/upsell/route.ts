import { NextRequest } from "next/server";
import { db } from "@/lib/auth";
import { err, fireWebhooks, formatKz, generateOrderNumber, notify, ok } from "@/lib/api";
import { readJson, str } from "@/lib/body";
import { paymentEntity } from "@/lib/payment-catalog";

// POST público: o cliente aceita uma oferta de upsell ou downsell após o pagamento.
// Cria uma encomenda adicional (AWAITING_PAYMENT) com referência própria.
export async function POST(req: NextRequest) {
  const body = await readJson(req);
  if (!body) return err("Dados inválidos");

  const orderNumber = str(body.orderNumber);
  const offerId = str(body.offerId);
  if (!orderNumber || !offerId) return err("orderNumber e offerId são obrigatórios");

  const original = await db.order.findUnique({
    where: { orderNumber },
    include: { customer: true, product: true },
  });
  if (!original) return err("Encomenda não encontrada", 404);

  // O upsell só fica disponível depois do pagamento confirmado
  if (original.status !== "PAID") {
    return err("A oferta fica disponível após o pagamento confirmado", 400);
  }

  const offer = await db.orderBump.findUnique({ where: { id: offerId } });
  if (!offer || offer.productId !== original.productId || !offer.active) {
    return err("Oferta indisponível", 404);
  }
  if (offer.kind !== "UPSELL" && offer.kind !== "DOWNSELL") {
    return err("Oferta inválida", 400);
  }

  // Não permitir aceitar a mesma oferta duas vezes para o mesmo cliente
  const already = await db.order.findFirst({
    where: { ownerId: original.ownerId, bumpId: offer.id, customerId: original.customerId },
  });
  if (already) {
    return err("Esta oferta já foi aceita nesta encomenda", 400);
  }

  // Usa o mesmo método de pagamento da encomenda original
  const method = await db.paymentMethod.findFirst({
    where: { userId: original.ownerId, type: original.paymentMethod, active: true },
  });
  if (!method) return err("Método de pagamento indisponível", 400);

  const order = await db.order.create({
    data: {
      orderNumber: generateOrderNumber(),
      productId: original.productId,
      customerId: original.customerId,
      ownerId: original.ownerId,
      amount: offer.price,
      bumpId: offer.id,
      bumpAmount: offer.price,
      total: offer.price,
      status: "AWAITING_PAYMENT",
      paymentMethod: original.paymentMethod,
      // A referência é o número do produtor; a entidade é fixa por carteira.
      reference: method.accountNumber.trim() || original.reference,
      utmSource: original.utmSource,
      utmMedium: original.utmMedium,
      utmCampaign: original.utmCampaign,
      utmContent: original.utmContent,
      utmTerm: original.utmTerm,
    },
  });

  const reference = order.reference;

  await notify(
    original.ownerId,
    `Oferta ${offer.kind === "UPSELL" ? "upsell" : "downsell"} aceita · ${order.orderNumber}`,
    `${original.customer.name} aceitou «${offer.title}» (${formatKz(offer.price)} Kz). Referência ${reference}.`,
    "ORDER"
  );

  await fireWebhooks(original.ownerId, "order.created", {
    orderNumber: order.orderNumber,
    total: order.total,
    product: offer.title,
    customer: original.customer.email,
    reference,
    kind: offer.kind,
  });

  return ok({
    order: {
      orderNumber: order.orderNumber,
      reference,
      entity: paymentEntity(original.paymentMethod),
      total: order.total,
      paymentMethod: order.paymentMethod,
      instructions: method.instructions || "",
    },
  });
}