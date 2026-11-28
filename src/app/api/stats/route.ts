import { NextRequest } from "next/server";
import { db, requireAuth } from "@/lib/auth";
import { ok } from "@/lib/api";

function dayLabel(date: Date): string {
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}`;
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;

  const [revenue, paidOrders, pendingOrders, reviewOrders, totalOrders, products, customers] =
    await Promise.all([
      db.order.aggregate({
        _sum: { total: true },
        where: { ownerId: user.id, status: "PAID" },
      }),
      db.order.count({ where: { ownerId: user.id, status: "PAID" } }),
      db.order.count({ where: { ownerId: user.id, status: "AWAITING_PAYMENT" } }),
      db.order.count({ where: { ownerId: user.id, status: "IN_REVIEW" } }),
      db.order.count({ where: { ownerId: user.id } }),
      db.product.count({ where: { ownerId: user.id } }),
      db.customer.count({ where: { ownerId: user.id } }),
    ]);

  // Receita dos últimos 14 dias
  const now = new Date();
  const rangeStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13);
  const buckets: Array<{ day: string; total: number }> = [];
  const index = new Map<string, number>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const label = dayLabel(d);
    index.set(label, buckets.length);
    buckets.push({ day: label, total: 0 });
  }

  const paidInRange = await db.order.findMany({
    where: {
      ownerId: user.id,
      status: "PAID",
      paidAt: { gte: rangeStart },
    },
    select: { total: true, paidAt: true, createdAt: true },
  });

  for (const order of paidInRange) {
    const when = order.paidAt ?? order.createdAt;
    const label = dayLabel(when);
    const bucketIndex = index.get(label);
    if (bucketIndex !== undefined) {
      buckets[bucketIndex].total += order.total;
    }
  }

  return ok({
    stats: {
      totalRevenue: revenue._sum.total ?? 0,
      paidOrders,
      pendingOrders,
      reviewOrders,
      totalOrders,
      products,
      customers,
      revenueByDay: buckets,
    },
  });
}