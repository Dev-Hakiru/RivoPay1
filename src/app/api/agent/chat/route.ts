import { NextRequest } from "next/server";
import ZAI from "z-ai-web-dev-sdk";
import { db, requireAuth } from "@/lib/auth";
import { err, ok, featureGuard } from "@/lib/api";
import { readJson } from "@/lib/body";

const AGENT_PROMPT = `És o Agente RIVO, assistente IA da plataforma RIVO de venda de produtos digitais em Angola. Ajudas produtores a criar produtos, definir preços em Kwanzas, configurar checkouts, entender métricas e estratégias de venda (tráfego pago, WhatsApp, UTM). Responde em português de Angola, curto e prático. Não inventes funcionalidades que não existem.`;

const FALLBACK_REPLY =
  "Estou com dificuldades técnicas neste momento. Tenta novamente em instantes.";

interface ChatMessageInput {
  role: string;
  content: string;
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;

  // Agente RIVO é exclusivo dos planos Pro e Business
  const guard = featureGuard(user.plan, "agent");
  if (guard) return guard;

  const body = await readJson(req);
  const rawMessages = Array.isArray(body?.messages) ? (body.messages as unknown[]) : [];

  const history: ChatMessageInput[] = rawMessages
    .map((m) => {
      const message = (m ?? {}) as { role?: unknown; content?: unknown };
      return {
        role: typeof message.role === "string" ? message.role : "",
        content: typeof message.content === "string" ? message.content : "",
      };
    })
    .filter((m) => (m.role === "user" || m.role === "assistant") && m.content.trim() !== "")
    .slice(-10)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));

  if (history.length === 0) return err("Mensagens inválidas", 400);

  const nProdutos = await db.product.count({ where: { ownerId: user.id } });
  const systemPrompt = `${AGENT_PROMPT}\n\nContexto do utilizador: nome ${user.name}, plano ${user.plan}, ${nProdutos} produto(s) criado(s).`;

  try {
    const zai = await ZAI.create();
    const completion = await zai.chat.completions.create({
      messages: [
        { role: "system", content: systemPrompt },
        ...history.map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
      ],
    });
    const reply: string = completion?.choices?.[0]?.message?.content ?? FALLBACK_REPLY;
    return ok({ reply: reply.trim() || FALLBACK_REPLY });
  } catch (e) {
    console.error("agent chat error:", e);
    return ok({ reply: FALLBACK_REPLY });
  }
}