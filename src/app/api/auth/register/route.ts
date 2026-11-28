import { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { attachSessionCookie, createSessionToken, db } from "@/lib/auth";
import { err, notify, ok, resolvePlanState } from "@/lib/api";
import { readJson, str } from "@/lib/body";

export async function POST(req: NextRequest) {
  const body = await readJson(req);
  if (!body) return err("Dados inválidos");

  const name = str(body.name);
  const email = str(body.email).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  const phone = str(body.phone);

  if (!name || !email || !password) {
    return err("Nome, email e palavra-passe são obrigatórios");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return err("Email inválido");
  }
  if (password.length < 6) {
    return err("A palavra-passe deve ter pelo menos 6 caracteres");
  }

  const existing = await db.user.findUnique({ where: { email } });
  if (existing) {
    return err("Este email já está registado", 409);
  }

  const hashed = await bcrypt.hash(password, 10);
  const created = await db.user.create({
    data: {
      name,
      email,
      password: hashed,
      phone: phone || null,
      role: "PRODUCER",
      plan: "TRIAL",
      planExpiresAt: new Date(Date.now() + 3 * 24 * 3600 * 1000),
      // O trial começa já utilizado: ao registar-se, a conta começa no Trial.
      trialUsed: true,
    },
  });

  await notify(
    created.id,
    "Bem-vindo ao RIVO 🎉",
    "A tua conta foi criada com sucesso. Cria o teu primeiro produto, configura os métodos de pagamento e começa a vender em Kwanzas.",
    "SYSTEM"
  );

  const user = {
    id: created.id,
    name: created.name,
    email: created.email,
    role: created.role,
    plan: created.plan,
    planExpired: false,
    planExpiresAt: created.planExpiresAt,
    trialUsed: created.trialUsed,
  };

  // O token vai no cookie E no corpo da resposta: em contextos onde o navegador
  // bloqueia cookies de terceiros (ex.: preview em iframe), o cliente guarda o
  // token e autentica-se via Authorization: Bearer.
  const token = await createSessionToken(user);
  const response = ok({ user, token });
  attachSessionCookie(response, token);
  return response;
}