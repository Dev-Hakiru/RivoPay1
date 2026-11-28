import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Health endpoint para o ambiente de deploy (FC).
 *
 * Regra crítica: este endpoint TEM de responder 200 rapidamente assim que o
 * servidor está a aceitar ligações — é a resposta ao health-check que decide
 * se o deploy é aceite. Por isso:
 *  - nunca espera pela base de dados (corre em paralelo com um timeout curto);
 *  - se o ping à BD falhar/timeout, continua 200 com db: "degraded"
 *    (a BD tem retry automático em src/lib/db.ts e recupera sozinha).
 */
export async function GET() {
  const startedAt = Date.now();

  let db: "ok" | "degraded" = "degraded";
  try {
    const { db: prisma } = await import("@/lib/db");
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("db-ping-timeout")), 1500),
      ),
    ]);
    db = "ok";
  } catch {
    db = "degraded";
  }

  return NextResponse.json(
    {
      ok: true,
      db,
      uptimeMs: Math.round(process.uptime() * 1000),
      tookMs: Date.now() - startedAt,
      ts: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}