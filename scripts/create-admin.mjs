// ============ RIVO — Criar/promover conta ADMIN ============
// Uso: bun scripts/create-admin.mjs <nome> <email> <senha>
// Idempotente: se o email já existir, promove para ADMIN e repõe a senha.
import { PrismaClient } from "@prisma/client";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import bcrypt from "bcryptjs";

// Mesma resolução do src/lib/db.ts: o .env da plataforma pode apontar
// para SQLite, mas a fonte de verdade remota é supabase/db-url.env.
function resolveDatabaseUrl() {
  const fromEnv = process.env.DATABASE_URL;
  const stablePath = join(process.cwd(), "supabase", "db-url.env");
  const hasStable = existsSync(stablePath);
  if (fromEnv && !(hasStable && fromEnv.startsWith("file:"))) return fromEnv;
  if (hasStable) {
    const line = readFileSync(stablePath, "utf-8")
      .split("\n")
      .find((l) => l.startsWith("DATABASE_URL="));
    const url = line?.slice("DATABASE_URL=".length).trim();
    if (url) return url;
  }
  return fromEnv;
}

const db = new PrismaClient({ datasourceUrl: resolveDatabaseUrl() });

const [nameArg, emailArg, passArg] = process.argv.slice(2);
// SEM segredos aqui: passa sempre os dados reais como argumentos.
// Ex.: bun scripts/create-admin.mjs "Nome" "email@exemplo.com" "SenhaForte123!"
const name = nameArg || "Administrador RIVO";
const email = (emailArg || "admin@exemplo.com").toLowerCase();
const password = passArg || "TrocaEstaSenha123!";

if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("Email inválido:", email);
  process.exit(1);
}
if (password.length < 6) {
  console.error("A palavra-passe deve ter pelo menos 6 caracteres");
  process.exit(1);
}

const hashed = await bcrypt.hash(password, 10);
const TEN_YEARS = new Date(Date.now() + 3650 * 24 * 3600 * 1000);

const existing = await db.user.findUnique({ where: { email } });

let user;
if (existing) {
  user = await db.user.update({
    where: { email },
    data: {
      role: "ADMIN",
      password: hashed,
      plan: "BUSINESS",
      planExpiresAt: TEN_YEARS,
      trialUsed: true,
    },
  });
  console.log("✓ Conta existente promovida a ADMIN:", user.email);
} else {
  user = await db.user.create({
    data: {
      name,
      email,
      password: hashed,
      role: "ADMIN",
      plan: "BUSINESS",
      planExpiresAt: TEN_YEARS,
      trialUsed: true,
    },
  });
  console.log("✓ Conta ADMIN criada:", user.email);
}

const alreadyNotified = await db.notification.findFirst({
  where: { userId: user.id, title: "Acesso de administrador" },
});
if (!alreadyNotified) {
  await db.notification.create({
    data: {
      userId: user.id,
      title: "Acesso de administrador",
      message:
        "Esta conta tem privilégios de ADMIN: painel de vendedores, encomendas, auditoria e estatísticas globais.",
      type: "SYSTEM",
    },
  });
  console.log("✓ Notificação de boas-vindas enviada");
}

console.log(JSON.stringify({ id: user.id, name: user.name, email: user.email, role: user.role, plan: user.plan }, null, 2));
await db.$disconnect();
