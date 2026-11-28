import { NextRequest } from "next/server";
import { db, requireAdmin } from "@/lib/auth";
import { ok } from "@/lib/api";

export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if ("error" in auth) return auth.error;

  const sellers = await db.user.findMany({
    where: { role: "PRODUCER" },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      plan: true,
      planExpiresAt: true,
      createdAt: true,
      _count: { select: { products: true, orders: true } },
    },
  });

  return ok({ sellers });
}