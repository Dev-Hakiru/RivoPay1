import { NextResponse } from "next/server";

// Diagnostico publico da cadeia de providers de analise IA.
// Nao expoe chaves nem dados privados: apenas indica quais providers
// estao ligados no ambiente de deploy e o modelo de cada um.
function providerLabel(baseUrl: string, fallbackLabel: string): string {
  const u = baseUrl.toLowerCase();
  if (u.includes("generativelanguage")) return "Google AI Studio (Gemini)";
  if (u.includes("api.mistral.ai")) return "Mistral";
  if (u.includes("openrouter.ai")) return "OpenRouter";
  if (u.includes("api.groq.com")) return "Groq";
  return fallbackLabel;
}

export async function GET() {
  const primaryBase = process.env.AI_BASE_URL ?? "";
  const fallbackBase = process.env.AI_FALLBACK_BASE_URL ?? "";
  const primaryKeys = (process.env.AI_API_KEY ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const fallbackKeys = (process.env.AI_FALLBACK_API_KEY ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const primaryModel = (process.env.AI_MODEL ?? "").split(",").map((s) => s.trim()).filter(Boolean)[0] ?? "gemini-3.8-flash";
  const fallbackModel = (process.env.AI_FALLBACK_MODEL ?? "").split(",").map((s) => s.trim()).filter(Boolean)[0] ?? "";

  const primaryConfigured = primaryKeys.length > 0;
  const fallbackConfigured = fallbackKeys.length > 0 && fallbackBase.length > 0;

  return NextResponse.json({
    build: "producer-agent-22",
    primary: {
      configured: primaryConfigured,
      provider: primaryConfigured
        ? providerLabel(primaryBase, "provider externo (OpenAI-compativel)")
        : "sandbox (glm-4.6v)",
      model: primaryConfigured ? primaryModel : "glm-4.6v",
    },
    fallback: {
      configured: fallbackConfigured,
      provider: fallbackConfigured
        ? providerLabel(fallbackBase, "provider externo (OpenAI-compativel)")
        : null,
      model: fallbackConfigured ? fallbackModel || "mistral-small-latest" : null,
    },
    note: fallbackConfigured
      ? "Cadeia activa: primario primeiro; em 429/503/timeout a analise salta automaticamente para o fallback."
      : "Fallback nao configurado: quando o primario esgotar a quota diaria (429) a analise falha. Configura AI_FALLBACK_BASE_URL, AI_FALLBACK_API_KEY e AI_FALLBACK_MODEL no Vercel e faz redeploy.",
  });
}
