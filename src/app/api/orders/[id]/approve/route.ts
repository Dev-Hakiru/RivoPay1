import { NextRequest } from "next/server";
import { db, requireAuth } from "@/lib/auth";
import { err, fireWebhooks, formatKz, notify, ok } from "@/lib/api";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;
  const { id } = await params;

  const order = await db.order.findUnique({
    where: { id },
    include: {
      product: { select: { id: true, name: true, slug: true } },
      customer: { select: { id: true, name: true, email: true } },
    },
  });
  if (!order) return err("Encomenda não encontrada", 404);
  if (order.ownerId !== user.id) return err("Sem permissão", 403);
  if (order.status !== "IN_REVIEW" && order.status !== "AWAITING_PAYMENT") {
    return err("Esta encomenda já não pode ser aprovada no estado atual", 400);
  }

  const updated = await db.order.update({
    where: { id: order.id },
    data: { status: "PAID", paidAt: new Date() },
    include: {
      product: { select: { id: true, name: true, slug: true } },
      customer: true,
      bump: { select: { id: true, title: true, price: true } },
    },
  });

  await notify(
    user.id,
    "Venda confirmada 🎉",
    `${order.customer.name} comprou ${order.product.name} (${formatKz(order.total)} Kz). Encomenda ${order.orderNumber}.`,
    "SALE"
  );

  await fireWebhooks(user.id, "order.paid", {
    orderNumber: order.orderNumber,
    total: order.total,
    product: order.product.name,
    customer: order.customer.email,
    paidAt: updated.paidAt,
  });

  await db.auditLog.create({
    data: {
      actorId: user.id,
      action: "order.approve",
      target: order.id,
      meta: JSON.stringify({ orderNumber: order.orderNumber, total: order.total }),
    },
  });

  return ok({ order: updated });
}