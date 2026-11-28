import { NextRequest } from "next/server";
import { db } from "@/lib/auth";
import { err, ok } from "@/lib/api";
import { paymentEntity } from "@/lib/payment-catalog";

export async function GET(req: NextRequest) {
  const orderNumber = req.nextUrl.searchParams.get("orderNumber") || "";
  if (!orderNumber) return err("orderNumber é obrigatório");

  const order = await db.order.findUnique({
    where: { orderNumber },
    include: {
      product: {
        select: {
          name: true,
          accessType: true,
          fileUrl: true,
          deliveryNote: true,
          slug: true,
        },
      },
    },
  });
  if (!order) return err("Encomenda não encontrada", 404);

  const paid = order.status === "PAID";

  // Entidade fixa por carteira (PayPay 10116 · Unitel Money 00930);
  // a referência já foi gravada na encomenda (o número do produtor).
  const method = await db.paymentMethod.findFirst({
    where: { userId: order.ownerId, type: order.paymentMethod, active: true },
  });
  const entity = paymentEntity(order.paymentMethod) || method?.accountNumber || null;

  // Ofertas pós-compra (upsell primeiro; o downsell é apresentado
  // quando o cliente recusa o upsell)
  let offers: { upsell: OfferView | null; downsell: OfferView | null } = {
    upsell: null,
    downsell: null,
  };
  if (paid) {
    const rows = await db.orderBump.findMany({
      where: { productId: order.productId, active: true, kind: { in: ["UPSELL", "DOWNSELL"] } },
      orderBy: { createdAt: "asc" },
    });
    const accepted = await db.order.findFirst({
      where: { customerId: order.customerId, bumpId: { in: rows.map((r) => r.id) } },
      select: { bumpId: true },
    });
    const offersView = rows
      .filter((r) => r.id !== accepted?.bumpId)
      .map((r) => ({ id: r.id, kind: r.kind, title: r.title, description: r.description, price: r.price }));
    offers = {
      upsell: offersView.find((o) => o.kind === "UPSELL") ?? null,
      downsell: offersView.find((o) => o.kind === "DOWNSELL") ?? null,
    };
  }

  return ok({
    order: {
      orderNumber: order.orderNumber,
      status: order.status,
      total: order.total,
      paymentMethod: order.paymentMethod,
      reference: order.reference,
      entity,
      instructions: method?.instructions ?? null,
      createdAt: order.createdAt,
      paidAt: order.paidAt,
      productName: order.product.name,
      accessType: order.product.accessType,
      fileUrl: paid ? order.product.fileUrl : null,
      deliveryNote: paid ? order.product.deliveryNote : null,
      productSlug: order.product.slug,
    },
    offers,
  });
}

interface OfferView {
  id: string;
  kind: string;
  title: string;
  description: string;
  price: number;
}