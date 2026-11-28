import { NextResponse } from "next/server";

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data as unknown as Record<string, unknown>, init);
}

export function err(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export function notify(userId: string, title: string, message: string, type: string) {
  // fire-and-forget notification creation
  return import("@/lib/db").then(({ db }) =>
    db.notification.create({ data: { userId, title, message, type } })
  ).catch(() => undefined);
}

// Generate a payment reference like KuboPay: 9-digit numeric
export function generateReference(): string {
  return String(Math.floor(100000000 + Math.random() * 900000000));
}

export function generateOrderNumber(): string {
  const ts = Date.now().toString(36).toUpperCase().slice(-6);
  const rand = Math.random().toString(36).toUpperCase().slice(2, 6);
  return `RIVO-${ts}${rand}`;
}

export const PLAN_LIMITS: Record<
  string,
  { products: number; webhooks: number; label: string; price: number }
> = {
  TRIAL: { products: 2, webhooks: 0, label: "Teste gratuito", price: 0 },
  STARTER: { products: 3, webhooks: 3, label: "Starter", price: 5000 },
  PRO: { products: 15, webhooks: 10, label: "Pro", price: 12000 },
  BUSINESS: { products: 9999, webhooks: Number.POSITIVE_INFINITY, label: "Business", price: 25000 },
  EXPIRED: { products: 0, webhooks: 0, label: "Expirado", price: 0 },
};

// Hierarquia dos planos: usado para comparar se um plano inclui uma funcionalidade.
const PLAN_RANK: Record<string, number> = {
  TRIAL: 0,
  STARTER: 1,
  PRO: 2,
  BUSINESS: 3,
};

// Funcionalidades exclusivas por plano (como anunciado na página de Preços).
export type PlanFeature =
  | "bumps" // Order bumps (upsell/downsell) — Starter+
  | "webhooks" // Webhooks e integrações automáticas — Starter+
  | "pixel" // Meta Pixel no checkout — Starter+
  | "utmify" // UTMify — Starter+
  | "tracking" // Rastreamento de eventos — Starter+
  | "members" // Área de membros — Pro+
  | "aiAnalysis" // Análise IA de comprovativos — Pro+
  | "agent"; // Agente RIVO (IA) — Pro+

const FEATURE_MIN_PLAN: Record<PlanFeature, string> = {
  bumps: "STARTER",
  webhooks: "STARTER",
  pixel: "STARTER",
  utmify: "STARTER",
  tracking: "STARTER",
  members: "PRO",
  aiAnalysis: "PRO",
  agent: "PRO",
};

const FEATURE_LABEL: Record<PlanFeature, string> = {
  bumps: "Order bumps",
  webhooks: "Webhooks e integrações",
  pixel: "Meta Pixel no checkout",
  utmify: "UTMify",
  tracking: "Rastreamento de eventos",
  members: "Área de membros",
  aiAnalysis: "Análise IA de comprovativos",
  agent: "Agente RIVO (IA)",
};

// Devolve o plano efetivo: se a assinatura expirou, o utilizador perde as
// funcionalidades do plano (fica em estado EXPIRED até renovar).
export function resolvePlanState(
  plan: string,
  planExpiresAt?: Date | string | null
): { plan: string; expired: boolean } {
  if (!planExpiresAt) return { plan, expired: false };
  const expired = new Date(planExpiresAt).getTime() < Date.now();
  return expired ? { plan: "EXPIRED", expired: true } : { plan, expired: false };
}

export function hasFeature(plan: string, feature: PlanFeature): boolean {
  const state = resolvePlanState(plan, undefined);
  const rank = PLAN_RANK[state.plan];
  const min = PLAN_RANK[FEATURE_MIN_PLAN[feature]] ?? 99;
  return rank !== undefined && rank >= min;
}

export function featureErrorMessage(plan: string, feature: PlanFeature): string {
  const min = FEATURE_MIN_PLAN[feature];
  const minLabel = PLAN_LIMITS[min]?.label ?? min;
  return `${FEATURE_LABEL[feature]} está disponível a partir do plano ${minLabel}. Faz upgrade na aba Assinatura.`;
}

// Guarda de funcionalidade: devolve um erro 403 pronto a enviar se o plano
// do utilizador não incluir a funcionalidade.
export function featureGuard(
  plan: string,
  feature: PlanFeature
): ReturnType<typeof err> | null {
  if (hasFeature(plan, feature)) return null;
  return err(featureErrorMessage(plan, feature), 403);
}

export async function fireWebhooks(
  userId: string,
  event: string,
  payload: Record<string, unknown>
) {
  const { db } = await import("@/lib/db");
  const webhooks = await db.webhook.findMany({
    where: { userId, active: true },
  });
  const matching = webhooks.filter((w) =>
    w.events.split(",").map((e) => e.trim()).includes(event)
  );
  await Promise.all(
    matching.map(async (w) => {
      try {
        const res = await fetch(w.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-RIVO-Signature": w.secret,
          },
          body: JSON.stringify({ event, data: payload }),
          signal: AbortSignal.timeout(5000),
        });
        await db.webhookLog.create({
          data: {
            webhookId: w.id,
            event,
            payload: JSON.stringify(payload),
            status: res.status,
          },
        });
      } catch (e) {
        await db.webhookLog.create({
          data: {
            webhookId: w.id,
            event,
            payload: JSON.stringify(payload),
            status: 0,
          },
        }).catch(() => undefined);
      }
    })
  );
}

export function formatKz(value: number): string {
  return new Intl.NumberFormat("pt-AO", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}
