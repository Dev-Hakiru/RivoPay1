import { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { attachSessionCookie, createSessionToken, db } from "@/lib/auth";
import { err, ok, resolvePlanState } from "@/lib/api";
import { readJson, str } from "@/lib/body";

export async function POST(req: NextRequest) {
  const body = await readJson(req);
  const email = str(body?.email).toLowerCase();
  const password = typeof body?.password === "string" ? body.password : "";

  if (!email || !password) {
    return err("Email e palavra-passe são obrigatórios");
  }

  const found = await db.user.findUnique({ where: { email } });
  if (!found) {
    return err("Credenciais inválidas", 401);
  }

  const match = await bcrypt.compare(password, found.password);
  if (!match) {
    return err("Credenciais inválidas", 401);
  }

  const state = resolvePlanState(found.plan, found.planExpiresAt);
  const user = {
    id: found.id,
    name: found.name,
    email: found.email,
    role: found.role,
    plan: found.plan,
    planExpired: state.expired,
    planExpiresAt: found.planExpiresAt,
    trialUsed: found.trialUsed,
  };

  // O token vai no cookie E no corpo da resposta (fallback Bearer para iframes
  // onde cookies de terceiros são bloqueados).
  const token = await createSessionToken(user);
  const response = ok({ user, token });
  attachSessionCookie(response, token);
  return response;
}