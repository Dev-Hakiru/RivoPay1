import { NextRequest } from "next/server";
import ZAI from "z-ai-web-dev-sdk";
import { db, requireAuth } from "@/lib/auth";
import { err, ok, featureGuard } from "@/lib/api";
import { num, readJson, str } from "@/lib/body";

type ZAIInstance = Awaited<ReturnType<typeof ZAI.create>>;
type VisionBody = Parameters<ZAIInstance["chat"]["completions"]["createVision"]>[0];

const SYSTEM_PROMPT = `És um analista de pagamentos da plataforma RIVO (Angola). Recebes a imagem de um comprovativo de pagamento por referência (PayPay ou Unitel Money) e deves analisá-la. Verifica se parece um screenshot real e válido de uma aplicação de pagamento angolana (normalmente mostra valor, referência, data/hora e estado de pagamento concluído). Extrai o valor, a referência e a data se forem visíveis. Responde APENAS com JSON válido, sem texto fora do JSON, no formato: {"veredicto":"APROVADO"|"REVISAR"|"REJEITADO","valor":number|null,"referencia":string|null,"data":string|null,"confianca":number,"observacoes":"resumo curto do que vês na imagem"}. "confianca" é um número entre 0 e 1.`;

function extractJsonBlock(text: string): Record<string, unknown> | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;

  // Análise IA de comprovativos é exclusiva dos planos Pro e Business
  const guard = featureGuard(user.plan, "aiAnalysis");
  if (guard) return guard;

  const { id } = await params;

  const order = await db.order.findUnique({
    where: { id },
    include: {
      product: { select: { id: true, name: true } },
      customer: { select: { id: true, name: true, email: true } },
    },
  });
  if (!order) return err("Encomenda não encontrada", 404);
  if (order.ownerId !== user.id) return err("Sem permissão", 403);
  if (!order.proofImage) return err("Sem comprovativo", 400);

  let aiAnalysis = "Análise automática indisponível. Verifica manualmente.";
  let aiConfidence = 0.5;

  try {
    const zai = await ZAI.create();
    const visionBody = {
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Analisa este comprovativo de pagamento por referência (PayPay/Unitel Money) e responde apenas com o JSON pedido.",
            },
            { type: "image_url", image_url: { url: order.proofImage } },
          ],
        },
      ],
    } as unknown as VisionBody;

    const completion = await zai.chat.completions.createVision(visionBody);
    const content: string = completion?.choices?.[0]?.message?.content ?? "";

    if (content.trim()) {
      const parsed = extractJsonBlock(content);
      if (parsed) {
        const verdict = str(parsed.veredicto ?? parsed.verdict, "REVISAR").toUpperCase();
        const observacoes = str(parsed.observacoes ?? parsed.observações, "");
        const referencia = str(parsed.referencia ?? parsed.referência, "");
        const data = str(parsed.data, "");
        const valor = parsed.valor;
        const conf = num(parsed.confianca ?? parsed.confidence, 0.5);
        aiConfidence = Math.min(1, Math.max(0, conf));
        const parts = [
          `Veredicto: ${verdict || "REVISAR"}`,
          observacoes,
          valor !== null && valor !== undefined && valor !== "" ? `Valor: ${String(valor)} Kz` : "",
          referencia ? `Referência: ${referencia}` : "",
          data ? `Data: ${data}` : "",
        ].filter(Boolean);
        aiAnalysis = parts.join(" | ");
      } else {
        aiAnalysis = content.trim().slice(0, 2000);
      }
    }
  } catch (e) {
    console.error("analyze proof error:", e);
    aiAnalysis = "Análise automática indisponível. Verifica manualmente.";
    aiConfidence = 0.5;
  }

  const updated = await db.order.update({
    where: { id: order.id },
    data: { aiAnalysis, aiConfidence },
    include: {
      product: { select: { id: true, name: true } },
      customer: true,
      bump: { select: { id: true, title: true, price: true } },
    },
  });

  return ok({ analysis: aiAnalysis, confidence: aiConfidence, order: updated });
}