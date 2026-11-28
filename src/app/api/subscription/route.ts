import { NextRequest } from "next/server";
import { db, requireAuth, setSessionCookie } from "@/lib/auth";
import { err, notify, ok, PLAN_LIMITS, resolvePlanState } from "@/lib/api";
import { readJson, str } from "@/lib/body";

const VALID_PLANS = ["TRIAL", "STARTER", "PRO", "BUSINESS"];

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;

  const body = await readJson(req);
  if (!body) return err("Dados inválidos");

  const plan = str(body.plan).toUpperCase();
  if (!VALID_PLANS.includes(plan)) return err("Plano inválido", 400);

  const dbUser = await db.user.findUnique({ where: { id: user.id } });
  if (!dbUser) return err("Utilizador não encontrado", 404);

  const state = resolvePlanState(dbUser.plan, dbUser.planExpiresAt);

  if (plan === "TRIAL" && dbUser.trialUsed) {
    return err("O teste gratuito já foi utilizado nesta conta", 400);
  }
  // "Já estás neste plano" apenas quando o plano está válido (não expirado)
  if (plan === dbUser.plan && !state.expired) {
    return err("Já estás neste plano", 400);
  }

  const days = plan === "TRIAL" ? 3 : 30;
  const planExpiresAt = new Date(Date.now() + days * 24 * 3600 * 1000);

  const updated = await db.user.update({
    where: { id: user.id },
    data: {
      plan,
      planExpiresAt,
      ...(plan === "TRIAL" ? { trialUsed: true } : {}),
    },
  });

  const label = PLAN_LIMITS[plan]?.label ?? plan;
  await notify(
    user.id,
    "Plano atualizado 🚀",
    `O teu plano foi alterado para ${label}. Aproveita todas as funcionalidades disponíveis.`,
    "SYSTEM"
  );

  await db.auditLog.create({
    data: {
      actorId: user.id,
      action: "subscription.change",
      target: user.id,
      meta: JSON.stringify({ from: dbUser.plan, to: plan }),
    },
  });

  // Renova o cookie de sessão com o plano novo
  const session = {
    id: updated.id,
    name: updated.name,
    email: updated.email,
    role: updated.role,
    plan: updated.plan,
  };

  const response = ok({
    user: {
      ...session,
      planExpired: false,
      planExpiresAt: updated.planExpiresAt,
      trialUsed: updated.trialUsed,
    },
  });
  await setSessionCookie(response, session);
  return response;
}