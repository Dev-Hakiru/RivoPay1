import { NextRequest } from "next/server";
import { db, requireAdmin } from "@/lib/auth";
import { ok } from "@/lib/api";

export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if ("error" in auth) return auth.error;

  const logs = await db.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { actor: { select: { id: true, name: true, email: true } } },
  });

  return ok({ logs });
}