import { NextRequest } from "next/server";
import { db, requireAuth } from "@/lib/auth";
import { ok } from "@/lib/api";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;

  const rows = await db.customer.findMany({
    where: { ownerId: auth.user.id },
    include: { orders: { orderBy: { createdAt: "desc" } } },
    orderBy: { createdAt: "desc" },
  });

  const customers = rows.map(({ orders, ...customer }) => ({
    ...customer,
    orders,
    _count: { orders: orders.length },
  }));

  return ok({ customers });
}