import { NextRequest } from "next/server";
import { db, requireAuth } from "@/lib/auth";
import { err, fireWebhooks, notify, ok } from "@/lib/api";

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
      product: { select: { id: true, name: true } },
      customer: { select: { id: true, name: true, email: true } },
    },
  });
  if (!order) return err("Encomenda não encontrada", 404);
  if (order.ownerId !== user.id) return err("Sem permissão", 403);
  if (order.status === "PAID") {
    return err("Esta encomenda já foi paga e não pode ser rejeitada", 400);
  }

  const updated = await db.order.update({
    where: { id: order.id },
    data: { status: "REJECTED" },
    include: {
      product: { select: { id: true, name: true } },
      customer: true,
      bump: { select: { id: true, title: true, price: true } },
    },
  });

  await notify(
    user.id,
    "Encomenda rejeitada",
    `A encomenda ${order.orderNumber} de ${order.customer.name} foi rejeitada.`,
    "ORDER"
  );

  await fireWebhooks(user.id, "order.rejected", {
    orderNumber: order.orderNumber,
    total: order.total,
    product: order.product.name,
    customer: order.customer.email,
  });

  await db.auditLog.create({
    data: {
      actorId: user.id,
      action: "order.reject",
      target: order.id,
      meta: JSON.stringify({ orderNumber: order.orderNumber }),
    },
  });

  return ok({ order: updated });
}