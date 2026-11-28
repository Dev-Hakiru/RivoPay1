import { NextRequest } from "next/server";
import { db, requireAuth } from "@/lib/auth";
import { ok } from "@/lib/api";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;

  const orders = await db.order.findMany({
    where: { ownerId: auth.user.id },
    include: {
      product: { select: { id: true, name: true, slug: true, image: true, type: true } },
      customer: true,
      bump: { select: { id: true, title: true, price: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return ok({ orders });
}