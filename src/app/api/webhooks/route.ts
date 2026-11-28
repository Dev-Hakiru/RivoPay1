import { NextRequest } from "next/server";
import { db, requireAuth } from "@/lib/auth";
import { err, ok, featureGuard, PLAN_LIMITS } from "@/lib/api";
import { readJson, str } from "@/lib/body";

const VALID_EVENTS = ["order.created", "order.paid", "order.rejected", "order.proof_received"];

function normalizeEvents(value: unknown): string {
  if (Array.isArray(value)) {
    const list = value
      .map((e) => str(e))
      .filter((e) => VALID_EVENTS.includes(e));
    return list.length > 0 ? list.join(",") : "order.paid";
  }
  const single = str(value, "order.paid");
  const list = single
    .split(",")
    .map((e) => e.trim())
    .filter((e) => VALID_EVENTS.includes(e));
  return list.length > 0 ? list.join(",") : "order.paid";
}

function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;

  const webhooks = await db.webhook.findMany({
    where: { userId: auth.user.id },
    include: { logs: { orderBy: { createdAt: "desc" }, take: 10 } },
    orderBy: { createdAt: "desc" },
  });

  return ok({ webhooks });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;

  // Webhooks são exclusivos do plano Starter+, com limite por plano
  const guard = featureGuard(user.plan, "webhooks");
  if (guard) return guard;

  const limit = PLAN_LIMITS[user.plan]?.webhooks ?? 0;
  const current = await db.webhook.count({ where: { userId: user.id } });
  if (current >= limit) {
    const label = PLAN_LIMITS[user.plan]?.label ?? user.plan;
    return err(
      limit === Number.POSITIVE_INFINITY
        ? "Não foi possível criar o webhook"
        : `O teu plano ${label} permite até ${limit} webhooks. Faz upgrade na aba Assinatura para criar mais.`,
      403
    );
  }

  const body = await readJson(req);
  if (!body) return err("Dados inválidos");

  const url = str(body.url);
  if (!isValidUrl(url)) return err("URL inválido");

  const webhook = await db.webhook.create({
    data: {
      userId: user.id,
      url,
      events: normalizeEvents(body.events),
      secret: crypto.randomUUID().replace(/-/g, ""),
      active: true,
    },
    include: { logs: { orderBy: { createdAt: "desc" }, take: 10 } },
  });

  return ok({ webhook }, { status: 201 });
}

export async function PUT(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;

  const id = req.nextUrl.searchParams.get("id") || "";
  if (!id) return err("id é obrigatório");

  const webhook = await db.webhook.findUnique({ where: { id } });
  if (!webhook || webhook.userId !== user.id) {
    return err("Webhook não encontrado ou sem permissão", 404);
  }

  const body = await readJson(req);
  if (!body) return err("Dados inválidos");

  const url = "url" in body ? str(body.url) : undefined;
  if (url !== undefined && !isValidUrl(url)) return err("URL inválido");

  const updated = await db.webhook.update({
    where: { id },
    data: {
      ...(url ? { url } : {}),
      ...("events" in body ? { events: normalizeEvents(body.events) } : {}),
      ...("active" in body && typeof body.active === "boolean"
        ? { active: body.active }
        : {}),
    },
    include: { logs: { orderBy: { createdAt: "desc" }, take: 10 } },
  });

  return ok({ webhook: updated });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;

  const id = req.nextUrl.searchParams.get("id") || "";
  if (!id) return err("id é obrigatório");

  const webhook = await db.webhook.findUnique({ where: { id } });
  if (!webhook || webhook.userId !== user.id) {
    return err("Webhook não encontrado ou sem permissão", 404);
  }

  await db.webhook.delete({ where: { id } });

  return ok({ ok: true });
}