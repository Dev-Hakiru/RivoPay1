import { NextRequest } from "next/server";
import { db, requireAdmin } from "@/lib/auth";
import { ok } from "@/lib/api";

export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if ("error" in auth) return auth.error;

  const [sellers, orders, paidOrders, revenue, products, recentSellers] = await Promise.all([
    db.user.count({ where: { role: "PRODUCER" } }),
    db.order.count(),
    db.order.count({ where: { status: "PAID" } }),
    db.order.aggregate({ _sum: { total: true }, where: { status: "PAID" } }),
    db.product.count(),
    db.user.findMany({
      where: { role: "PRODUCER" },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true,
        name: true,
        email: true,
        plan: true,
        createdAt: true,
        _count: { select: { orders: true } },
      },
    }),
  ]);

  return ok({
    stats: {
      sellers,
      orders,
      paidOrders,
      revenue: revenue._sum.total ?? 0,
      products,
      recentSellers: recentSellers.map((seller) => ({
        id: seller.id,
        name: seller.name,
        email: seller.email,
        plan: seller.plan,
        createdAt: seller.createdAt,
        orders: seller._count.orders,
      })),
    },
  });
}