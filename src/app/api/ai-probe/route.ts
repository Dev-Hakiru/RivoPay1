import { NextResponse } from "next/server";
import { analyzeProofImage, describeAiFailure, type ProofContext } from "@/lib/ai";

// ROTA TEMPORARIA DE DIAGNOSTICO (marker 23): corre o MESMO pipeline de
// analise IA (primario -> fallback) sobre um comprovativo enviado em POST,
// para validacao fim-a-fim em producao. Nao expoe chaves nem registra no
// historico do agente. REMOVER apos a validacao da cadeia.
export const maxDuration = 60;

// Cooldown simples em memoria: no maximo 1 probe por 8 s por instancia.
let lastRunAt = 0;
const PROBE_COOLDOWN_MS = 8_000;

const TEST_CTX: ProofContext = {
  orderNumber: 0,
  expectedKz: 12345,
  expectedEntity: "000",
  expectedReference: "000",
  provider: "TESTE",
};

export async function POST(req: Request) {
  const now = Date.now();
  if (now - lastRunAt < PROBE_COOLDOWN_MS) {
    return NextResponse.json(
      { ok: false, error: "probe em cooldown, tenta de novo em segundos" },
      { status: 429 },
    );
  }
  lastRunAt = now;

  let dataUrl = "";
  try {
    const body = (await req.json()) as { dataUrl?: unknown };
    dataUrl = typeof body.dataUrl === "string" ? body.dataUrl : "";
  } catch {
    return NextResponse.json({ ok: false, error: "corpo JSON invalido" }, { status: 400 });
  }
  if (!/^data:(image\/(jpeg|jpg|png|webp|gif)|application\/pdf);base64,/.test(dataUrl)) {
    return NextResponse.json(
      { ok: false, error: "dataUrl precisa ser imagem (jpeg/png/webp/gif) ou PDF em base64" },
      { status: 400 },
    );
  }
  if (dataUrl.length > 13_900_000) {
    return NextResponse.json({ ok: false, error: "comprovativo demasiado grande" }, { status: 413 });
  }

  const isPdf = dataUrl.startsWith("data:application/pdf");
  const started = Date.now();
  try {
    const analysis = await analyzeProofImage(dataUrl, TEST_CTX);
    return NextResponse.json({
      ok: true,
      kind: isPdf ? "pdf" : "imagem",
      elapsedMs: Date.now() - started,
      analysis,
      nota: "valores esperados sao sinteticos (12345/000/000) — veredicto e confianca servem so para validar o pipeline",
    });
  } catch (e) {
    const status = (e as { status?: number }).status;
    return NextResponse.json(
      {
        ok: false,
        kind: isPdf ? "pdf" : "imagem",
        elapsedMs: Date.now() - started,
        status: status ?? null,
        raw: (e instanceof Error ? e.message : String(e)).slice(0, 500),
        actionable: describeAiFailure(e),
      },
      { status: 200 },
    );
  }
}
