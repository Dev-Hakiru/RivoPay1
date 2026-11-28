import { NextRequest } from "next/server";
import { db, requireAdmin } from "@/lib/auth";
import { ok } from "@/lib/api";

export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if ("error" in auth) return auth.error;

  const orders = await db.order.findMany({
    include: {
      product: { select: { id: true, name: true } },
      customer: true,
      owner: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return ok({ orders });
}