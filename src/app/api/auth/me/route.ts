import { NextRequest } from "next/server";
import { db, requireAuth } from "@/lib/auth";
import { err, ok, resolvePlanState } from "@/lib/api";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;

  // Vai à BD buscar dados frescos (o JWT pode ter plano desatualizado).
  const user = await db.user.findUnique({
    where: { id: auth.user.id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      plan: true,
      planExpiresAt: true,
      trialUsed: true,
      phone: true,
      createdAt: true,
    },
  });

  if (!user) return err("Não autenticado", 401);
  const state = resolvePlanState(user.plan, user.planExpiresAt);
  return ok({ user: { ...user, planExpired: state.expired } });
}