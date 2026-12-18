// AI proof (comprovativo) analysis using a vision model.
// Backend only: never import this from client code.
//
// Provider selection (server env vars):
//   - AI_API_KEY set  -> external OpenAI-compatible vision API (works on
//     Netlify/Vercel/VPS). Defaults target Google AI Studio's free tier:
//       AI_BASE_URL = https://generativelanguage.googleapis.com/v1beta/openai
//       AI_MODEL    = gemini-3.8-flash (ou lista separada por virgulas)
//     AI_API_KEY aceita VARIAS chaves separadas por virgula — quando uma
//     esgota a quota diaria (429) ou e invalida (401/403), a seguinte e
//     usada automaticamente (rotacao; cada chave Google free = +quota diaria).
//     Other compatible providers (same code, different env):
//       OpenRouter: AI_BASE_URL=https://openrouter.ai/api/v1
//                   AI_MODEL=lista separada por virgulas, ex.:
//                   google/gemma-4-31b-it:free,google/gemma-4-26b-a4b-it:free
//       Groq:       free tier atual ja nao inclui modelos de visao
//                   (verificado a 2026-12-04) — usar Mistral/OpenRouter/Google.
//   - Fallback gratuito opcional, acionado sozinho quando o primario falha
//     (429 quota diaria, 503 congestionamento, timeout, chave invalida):
//       AI_FALLBACK_BASE_URL + AI_FALLBACK_API_KEY (+ AI_FALLBACK_MODEL).
//       Mistral free: base https://api.mistral.ai/v1, model
//       mistral-small-latest — le IMAGENS E PDFS nativamente (document_url),
//       free tier ~1B tokens/mes (muito acima do Google free).
//       OpenRouter free: so imagens nos modelos ":free"; PDFs continuam no
//       caminho Google/Mistral.
//   - AI_API_KEY unset e sem fallback -> z-ai SDK (available inside the Z.ai
//     sandbox only; on external hosts the call fails and routes degrade
//     gracefully to 503).
import ZAI from 'z-ai-web-dev-sdk'
import { createHash } from 'node:crypto'

export type ProofAnalysis = {
  verdict: 'APPROVED' | 'REJECTED' | 'UNCERTAIN'
  confidence: number
  isPaymentProof: boolean
  summary: string
  detected: {
    amountKz: number | null
    entity: string | null
    reference: string | null
    provider: string | null
    date: string | null
  }
  warnings: string[]
}

export type ProofContext = {
  orderNumber: number
  expectedKz: number
  expectedEntity: string
  expectedReference: string
  provider: string
}

const PROVIDER_NAMES: Record<string, string> = {
  PAYPAY: 'PayPay',
  EKWANZA: 'E-Kwanza',
}

/* ============ Providers: primario + fallback gratuito (cadeia) ============ */

// Lista "a,b,c" -> ["a","b","c"] (chaves e modelos aceitam multiplas entradas).
function splitList(v: string | undefined): string[] {
  return (v ?? '').split(',').map((s) => s.trim()).filter(Boolean)
}

type VisionProvider = {
  label: string
  baseUrl: string
  keys: string[]
  models: string[]
  isGoogle: boolean
  isMistral: boolean
}

const GOOGLE_OPENAI_BASE = 'https://generativelanguage.googleapis.com/v1beta/openai'

function providerFromEnv(
  label: string,
  baseUrlRaw: string,
  apiKeyRaw: string,
  modelRaw: string,
  defaultModel: string,
): VisionProvider | null {
  const baseUrl = baseUrlRaw.replace(/\/+$/, '')
  const keys = splitList(apiKeyRaw)
  if (!baseUrl || keys.length === 0) return null
  const isMistral = baseUrl.includes('api.mistral.ai')
  const models = splitList(modelRaw)
  if (models.length === 0 && defaultModel) models.push(defaultModel)
  if (models.length === 0) return null
  return {
    label,
    baseUrl,
    keys,
    models,
    isGoogle: baseUrl.includes('generativelanguage.googleapis.com'),
    isMistral,
  }
}

// Primario: AI_BASE_URL/AI_API_KEY/AI_MODEL (Google AI Studio por defeito).
// Fallback gratuito opcional: AI_FALLBACK_BASE_URL/AI_FALLBACK_API_KEY/
// AI_FALLBACK_MODEL — tentado automaticamente quando o primario esgota a
// quota diaria (429), sobrecarrega (503), pendura ate o cap ou a chave
// e invalida. Exemplos:
//   Mistral free:    base https://api.mistral.ai/v1
//                    model mistral-small-latest (imagens E PDFs)
//   OpenRouter free: base https://openrouter.ai/api/v1
//                    model google/gemma-4-31b-it:free (so imagens)
function buildVisionProviders(): VisionProvider[] {
  const providers: VisionProvider[] = []
  const primary = providerFromEnv(
    'primario',
    process.env.AI_BASE_URL ?? GOOGLE_OPENAI_BASE,
    process.env.AI_API_KEY ?? '',
    process.env.AI_MODEL ?? '',
    'gemini-3.8-flash',
  )
  if (primary) providers.push(primary)
  const fallbackBase = process.env.AI_FALLBACK_BASE_URL ?? ''
  const fallback = providerFromEnv(
    'fallback',
    fallbackBase,
    process.env.AI_FALLBACK_API_KEY ?? '',
    process.env.AI_FALLBACK_MODEL ?? '',
    fallbackBase.includes('api.mistral.ai') ? 'mistral-small-latest' : '',
  )
  if (fallback) providers.push(fallback)
  return providers
}

function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1] : text
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) throw new Error('Sem JSON na resposta do modelo.')
  return JSON.parse(candidate.slice(start, end + 1))
}

// Formats the vision models can actually parse. Anything else (HEIC, TIFF,
// BMP, AVIF...) must be rejected with a friendly message instead of a raw
// API error.
const SUPPORTED_IMAGE_MIMES = /^data:image\/(jpeg|jpg|png|webp|gif);/i
// Comprovativos em PDF (extrato do app do banco, ex.: BAI Multicaixa Express)
// sao suportados: os modelos Gemini leem PDFs via data URL, sem conversao.
const SUPPORTED_PDF_MIME = /^data:application\/pdf;/i
const MAX_VISION_DATAURL_CHARS = 5_500_000 // ~4 MB binary after base64
// PDFs podem ser maiores: o upload aceita 10 MB e o limite da API (20 MB por
// pedido) da folga para ~13,9 M chars de base64.
const MAX_PDF_DATAURL_CHARS = 13_900_000

function buildPrompt(ctx: ProofContext, isPdf: boolean): string {
  const providerName = PROVIDER_NAMES[ctx.provider] ?? ctx.provider
  return [
    isPdf
      ? 'Analisa este documento PDF de comprovativo de pagamento por referencia (Angola).'
      : 'Analisa esta imagem de comprovativo de pagamento por referencia (Angola).',
    `Contexto da encomenda #${ctx.orderNumber}:`,
    `- Valor esperado: ${ctx.expectedKz} Kz`,
    `- Entidade esperada: ${ctx.expectedEntity}`,
    `- Referencia esperada: ${ctx.expectedReference}`,
    `- Metodo: ${providerName}`,
    `- Data de hoje (referencia para julgar datas): ${new Date().toISOString().slice(0, 10)}`,
    '',
    'Responde APENAS com um objeto JSON valido, sem markdown, com esta estrutura exata:',
    '{"verdict":"APPROVED|REJECTED|UNCERTAIN","confidence":0-100,"isPaymentProof":true|false,"summary":"1-2 frases em portugues de Angola","detected":{"amountKz":numero ou null,"entity":"texto ou null","reference":"texto ou null","provider":"texto ou null","date":"texto ou null"},"warnings":["lista de problemas"]}',
    '',
    'Regras de decisao:',
    '- APPROVED: e um comprovativo de pagamento e o valor e/ou a referencia visivel corresponde ao esperado.',
    '- REJECTED: os dados visiveis contradizem o esperado (valor diferente, referencia diferente, comprovativo de outra coisa).',
    '- UNCERTAIN: imagem ilegivel, incompleta, sem dados suficientes ou inconsistente.',
    '- Inclui warnings quando detectares diferenca de valor, diferenca de referencia, imagem editada, qualidade baixa ou dados ilegiveis.',
    '- Sinais de fraude a procurar: areas recortadas ou coladas, fonte/tamanho inconsistente entre campos, valores sobrepostos a texto original, print reutilizado com dados de outra transacao, entidade ou referencia diferentes das esperadas, data no futuro ou com mais de 30 dias. Marca cada sinal como warning e reduz a confidence.',
    '- Nao inventes dados: so reporta o que esta realmente legivel na imagem. Campo ilegivel = null.',
    '- confidence entre 0 e 100 reflete a certeza da analise.',
  ].join('\n')
}

async function callCompatVision(
  dataUrl: string,
  prompt: string,
  apiKey: string,
  model: string,
  timeoutMs: number,
  baseUrl: string,
  imageAsString = false,
): Promise<string> {
  const base = baseUrl.replace(/\/+$/, '')
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            // Mistral usa image_url como string simples; os providers
            // OpenAI-compatible (Google, OpenRouter) usam objeto { url }.
            { type: 'image_url', image_url: imageAsString ? dataUrl : { url: dataUrl } },
          ],
        },
      ],
      temperature: 0.1,
      max_tokens: 900,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    const err = new Error(`API de visao respondeu ${res.status}: ${detail.slice(0, 240)}`) as Error & { status?: number; detail?: string }
    err.status = res.status
    // Detalhe integral (ate 4 KB) para poder extrair retryDelay dos 429.
    err.detail = detail.slice(0, 4_000)
    throw err
  }
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string | null } }> }
  const content = json.choices?.[0]?.message?.content
  if (!content || typeof content !== 'string') throw new Error('Resposta vazia da API de visao.')
  return content
}

// PDFs seguem o caminho NATIVO do Gemini (generateContent + inline_data).
// A camada OpenAI-compat (chat/completions com image_url) ACEITA o pedido
// com um PDF mas fica pendurada sem responder — diagnosticado em producao
// a 2026-12-14: comprovativo de 24 KB abortou sempre por timeout (cap de
// 12 s e depois de 20 s), enquanto uma imagem PNG de 54 KB responde em
// ~3,5 s pelo mesmo caminho. O endpoint nativo documenta PDFs via
// inline_data (mime_type application/pdf) e responde em poucos segundos.
async function callNativePdfVision(
  dataUrl: string,
  prompt: string,
  apiKey: string,
  model: string,
  timeoutMs: number,
): Promise<string> {
  const base = 'https://generativelanguage.googleapis.com/v1beta'
  const b64 = dataUrl.slice(dataUrl.indexOf(';base64,') + ';base64,'.length)
  const res = await fetch(`${base}/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: 'application/pdf', data: b64 } },
          ],
        },
      ],
      generationConfig: { temperature: 0.1, maxOutputTokens: 900 },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    const err = new Error(`API de visao (PDF nativo) respondeu ${res.status}: ${detail.slice(0, 240)}`) as Error & { status?: number; detail?: string }
    err.status = res.status
    err.detail = detail.slice(0, 4_000)
    throw err
  }
  const json = (await res.json()) as {
    candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string }> } }>
    promptFeedback?: { blockReason?: string }
  }
  const text = (json.candidates?.[0]?.content?.parts ?? [])
    .map((p) => p.text ?? '')
    .join('')
    .trim()
  if (!text) {
    const why = json.promptFeedback?.blockReason ?? json.candidates?.[0]?.finishReason ?? 'vazio'
    throw new Error(`Resposta vazia da API de visao (motivo: ${why}).`)
  }
  return text
}

// Mistral Small 3.1+ le PDFs nativamente via document_url (data URL base64)
// na propria chat completions — ao contrario da camada OpenAI-compat generica,
// que aceita PDF em image_url e fica pendurada (diagnostico de 2026-12-14).
// Isto mantem a analise de PDFs a funcionar mesmo quando o Google esgota a
// quota diaria.
async function callMistralPdfVision(
  dataUrl: string,
  prompt: string,
  apiKey: string,
  model: string,
  timeoutMs: number,
  baseUrl: string,
): Promise<string> {
  const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'document_url', document_url: dataUrl },
          ],
        },
      ],
      temperature: 0.1,
      max_tokens: 900,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    const err = new Error(`API de visao (Mistral/PDF) respondeu ${res.status}: ${detail.slice(0, 240)}`) as Error & { status?: number; detail?: string }
    err.status = res.status
    err.detail = detail.slice(0, 4_000)
    throw err
  }
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string | null } }> }
  const content = json.choices?.[0]?.message?.content
  if (!content || typeof content !== 'string') throw new Error('Resposta vazia da API de visao (Mistral/PDF).')
  return content
}

// Free tiers congestionam em picos e esgotam quota: o Gemini responde
// 503 UNAVAILABLE ("high demand"), 429 RESOURCE_EXHAUSTED ("You exceeded
// your current quota") ou aceita o pedido e pendura ate o cap. Estrategia:
//   - Budget total de 50 s (AI_BUDGET_MS configuravel, teto 50 s); a rota
//     declara maxDuration 60 no plano Hobby.
//   - Cadeia de providers: primario (Google AI Studio por defeito) e, se
//     configurado, o fallback gratuito — cada provider recebe uma fatia do
//     budget para garantir que o fallback chega a ser tentado.
//   - Dentro de cada provider: varias chaves (rotacao em quota/401) e varios
//     modelos (listas separadas por virgulas).
//   - Cada modelo e tentado ATE 3 VEZES com backoff exponencial (2,5 s,
//     5 s, 10 s) — resolve 503 transitorios e penduras curtos.
//   - 429: repetir contra quota esgotada nunca resolve em 2,5 s; so repetir
//     se a resposta trouxer RetryInfo.retryDelay que caiba no budget (max
//     25 s); caso contrario saltar para o modelo seguinte e depois para a
//     chave/provider seguinte.
//   - 401/403 (chave invalida) roda para a chave seguinte; 400/404 (modelo
//     reformado) passa ao modelo seguinte; 503/5xx/timeout/rede = backoff.
const RETRY_PAUSES_MS = [2_500, 5_000, 10_000]
const MAX_ATTEMPTS_PER_MODEL = 3
const MAX_RETRY_DELAY_MS = 25_000

// Google 429 inclui "details":[{"@type":"...RetryInfo","retryDelay":"26s"}].
// O texto veio truncado nos logs anteriores; o detail integral (4 KB) garante
// que o campo aparece.
function parseRetryDelayMs(detail: string | undefined): number | null {
  if (!detail) return null
  const m = detail.match(/"retryDelay"\s*:\s*"(\d+)s"/i)
  if (!m) return null
  const s = Number(m[1])
  return Number.isFinite(s) && s > 0 ? s * 1_000 : null
}

function isRetryableAiError(e: unknown): boolean {
  const status = (e as { status?: number }).status
  // Sem .status = timeout (AbortSignal) ou erro de rede: repetir.
  if (status == null) return true
  return status === 429 || status >= 500
}

async function callExternalVision(dataUrl: string, prompt: string, isPdf: boolean): Promise<string> {
  const providers = buildVisionProviders()
  // Budget: 50 s por defeito (teto 50 s; antes era 30 s — os comprovativos
  // em PDF do BAI demoravam >12 s sob congestao e esgotavam o budget antes
  // de o 2.o tentativo conseguir responder). A rota declara maxDuration 60.
  const deadline = Date.now() + Math.max(4_000, Math.min(50_000, Number(process.env.AI_BUDGET_MS) || 50_000))
  let lastError: Error = new Error('Resposta vazia da API de visao.')
  let attemptedAny = false
  let primaryError: (Error & { status?: number; detail?: string }) | null = null
  // Providers sem leitura nativa de PDF (ex.: fallbacks OpenAI-compat como
  // Z.ai/OpenRouter) saem da cadeia ANTES do loop em pedidos PDF: a camada
  // compat aceita PDF em image_url e pendura ate timeout, e manter o provider
  // na lista partia o budget a meio — assim quem le PDFs (Google/Mistral)
  // recebe o tempo integral em vez de metade.
  const chain = isPdf ? providers.filter((p) => p.isGoogle || p.isMistral) : providers
  for (let pi = 0; pi < chain.length; pi++) {
    const prov = chain[pi]
    const remainingAll = deadline - Date.now()
    if (remainingAll < 2_000) break
    // Fatia do provider: com fallback configurado, o primario nao pode
    // consumir o budget inteiro — divide o tempo restante em partes iguais.
    const providersLeft = chain.length - pi
    const slice = providersLeft > 1 ? Math.max(6_000, Math.floor(remainingAll / providersLeft)) : remainingAll
    const providerDeadline = Date.now() + Math.min(slice, remainingAll)
    for (const key of prov.keys) {
      for (let mi = 0; mi < prov.models.length; mi++) {
        const model = prov.models[mi]
        for (let attempt = 1; attempt <= MAX_ATTEMPTS_PER_MODEL; attempt++) {
          const remaining = Math.min(providerDeadline, deadline) - Date.now()
          if (remaining < 2_000) break
          const modelsLeft = prov.models.length - mi
          const perModel = Math.max(2_000, Math.min(25_000, Math.floor(remaining / modelsLeft)))
          // 1.a tentativa com folga: PDFs nativos demoram mais sob congestao
          // (12 s abortava comprovativos legitimos); imagens respondem
          // tipicamente em poucos segundos mas o free tier pendura — 15 s.
          const cap = attempt === 1 ? Math.min(perModel, isPdf ? 20_000 : 15_000) : perModel
          attemptedAny = true
          try {
            // PDFs: caminho nativo do Google (inline_data) ou Mistral
            // (document_url). Imagens: camada OpenAI-compat (image_url).
            const content = isPdf && prov.isGoogle
              ? await callNativePdfVision(dataUrl, prompt, key, model, cap)
              : isPdf && prov.isMistral
                ? await callMistralPdfVision(dataUrl, prompt, key, model, cap, prov.baseUrl)
                : await callCompatVision(dataUrl, prompt, key, model, cap, prov.baseUrl, prov.isMistral)
            console.log('[rivo:ai]', `analise concluida via ${prov.label}:${model}${isPdf ? ' (pdf)' : ''}`)
            return content
          } catch (e) {
            lastError = e instanceof Error ? e : new Error(String(e))
            const status = (e as { status?: number }).status
            // 401/403 = chave invalida/sem permissao: rodar para a chave
            // seguinte (rotacao); so e fatal quando todas falham.
            if (status === 401 || status === 403) break
            // 404/400 = modelo/formato invalido: nao insistir neste modelo.
            if (!isRetryableAiError(e)) break
            if (status === 429) {
              // Quota esgotada: so repetir quando a resposta indica uma espera
              // concreta que caiba no budget (ex. "retryDelay":"18s"). Sem isso,
              // saltar de imediato para o modelo/chave/provider seguinte.
              const wait = parseRetryDelayMs((e as { detail?: string }).detail)
              const budgetLeft = Math.min(providerDeadline, deadline) - Date.now()
              if (
                wait != null &&
                wait <= MAX_RETRY_DELAY_MS &&
                attempt < MAX_ATTEMPTS_PER_MODEL &&
                budgetLeft > wait + 2_500
              ) {
                await new Promise((r) => setTimeout(r, wait))
                continue
              }
              break
            }
            // Backoff exponencial e repetir, se ainda houver budget.
            const pause = RETRY_PAUSES_MS[Math.min(attempt - 1, RETRY_PAUSES_MS.length - 1)]
            if (attempt < MAX_ATTEMPTS_PER_MODEL && Math.min(providerDeadline, deadline) - Date.now() > pause + 2_500) {
              await new Promise((r) => setTimeout(r, pause))
              continue
            }
            break
          }
        }
      }
    }
    if (attemptedAny && primaryError == null) {
      primaryError = lastError as Error & { status?: number; detail?: string }
    }
  }
  if (!attemptedAny) {
    throw new Error('Nenhum provider de visao configurado le PDFs. Configura Google (AI_API_KEY) ou Mistral (AI_FALLBACK_BASE_URL=https://api.mistral.ai/v1), ou envia o comprovativo em JPG/PNG.')
  }
  // Se o primario E o fallback falharam, reporta ambos: o status do primario
  // e preservado para a mensagem accionavel (429, etc.).
  if (primaryError && primaryError !== lastError) {
    const combined = new Error(
      `Primario: ${primaryError.message.slice(0, 150)} | Fallback: ${lastError.message.slice(0, 150)}`,
    ) as Error & { status?: number; detail?: string }
    combined.status = primaryError.status
    combined.detail = primaryError.detail
    throw combined
  }
  throw lastError
}

async function callSandboxVision(dataUrl: string, prompt: string): Promise<string> {
  // Guard: a hung model call must never hold a serverless request forever.
  return Promise.race([
    (async () => {
      const zai = await ZAI.create()
      const completion = await zai.chat.completions.createVision({
        model: 'glm-4.6v',
        messages: [
          { role: 'user', content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: dataUrl } },
          ] },
        ],
        thinking: { type: 'disabled' },
      })
      const content = completion.choices?.[0]?.message?.content
      if (!content || typeof content !== 'string') throw new Error('Resposta vazia do modelo de visao.')
      return content
    })(),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('A analise por IA excedeu o tempo limite.')), 60_000),
    ),
  ])
}

export async function analyzeProofImage(dataUrl: string, ctx: ProofContext): Promise<ProofAnalysis> {
  const isPdf = SUPPORTED_PDF_MIME.test(dataUrl)
  if (!isPdf && !SUPPORTED_IMAGE_MIMES.test(dataUrl)) {
    throw new Error('Formato de comprovativo nao suportado pela analise IA. Formatos aceites: JPG, PNG, WEBP, GIF e PDF.')
  }
  if (dataUrl.length > (isPdf ? MAX_PDF_DATAURL_CHARS : MAX_VISION_DATAURL_CHARS)) {
    throw new Error('Comprovativo demasiado grande para analise IA (maximo ~9 MB em PDF, ~4 MB em imagem). Pede uma versao mais leve.')
  }
  const prompt = buildPrompt(ctx, isPdf)
  const providers = buildVisionProviders()
  if (providers.length === 0) {
    // Sem AI_API_KEY nem fallback: modelo de visao local do sandbox
    // (glm-4.6v) — nao le PDFs.
    if (isPdf) {
      throw new Error('Analise de PDF temporariamente indisponivel. Pede ao comprador para reenviar em JPG ou PNG.')
    }
    return parseProofAnalysis(await callSandboxVision(dataUrl, prompt))
  }
  if (isPdf && !providers.some((p) => p.isGoogle || p.isMistral)) {
    // Providers sem leitura nativa de PDF: falhar rapido em vez de gastar o
    // budget num pedido que a camada compat deixa pendurado.
    throw new Error('Analise de PDF temporariamente indisponivel neste provider. Pede ao comprador para reenviar em JPG ou PNG.')
  }
  return parseProofAnalysis(await callExternalVision(dataUrl, prompt, isPdf))
}

function parseProofAnalysis(content: string): ProofAnalysis {
  const raw = extractJson(content) as Record<string, unknown>

  const verdictRaw = String(raw.verdict ?? 'UNCERTAIN').toUpperCase()
  const verdict: ProofAnalysis['verdict'] = verdictRaw === 'APPROVED' || verdictRaw === 'REJECTED' ? verdictRaw : 'UNCERTAIN'
  const detected = (raw.detected ?? {}) as Record<string, unknown>
  const warnings = Array.isArray(raw.warnings) ? raw.warnings.map((w) => String(w)).slice(0, 6) : []
  const amountRaw = Number(detected.amountKz)

  return {
    verdict,
    confidence: Math.max(0, Math.min(100, Math.round(Number(raw.confidence) || 0))),
    isPaymentProof: Boolean(raw.isPaymentProof),
    summary: String(raw.summary ?? '').slice(0, 600),
    detected: {
      amountKz: Number.isFinite(amountRaw) && amountRaw > 0 ? Math.round(amountRaw) : null,
      entity: detected.entity ? String(detected.entity).slice(0, 30) : null,
      reference: detected.reference ? String(detected.reference).slice(0, 30) : null,
      provider: detected.provider ? String(detected.provider).slice(0, 40) : null,
      date: detected.date ? String(detected.date).slice(0, 40) : null,
    },
    warnings,
  }
}

/* ============ Mensagem accionavel para o Historico do Agente ============ */

// As entradas ERROR do historico passam a mostrar uma mensagem em portugues
// que diz ao produtor O QUE fazer, com o detalhe tecnico original no fim
// (entre parenteses rectos) para diagnostico.
export function describeAiFailure(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e)
  const status = (e as { status?: number }).status
  if (status === 429) {
    return 'Limite de utilizacao da API de visao atingido (429). Com fallback configurado (AI_FALLBACK_BASE_URL/AI_FALLBACK_API_KEY) a analise continua sozinha; verifica se a chave do fallback tambem nao esgotou o limite diario. Alternativa: adiciona uma 2.a chave Google em AI_API_KEY (separada por virgula) — a rotacao e automatica.'
  }
  if (status === 503) {
    return 'Servico de analise sobrecarregado (503 — alta procura no modelo). Foram feitas varias tentativas automaticas; tenta novamente em segundos.'
  }
  if (status === 401 || status === 403) {
    return 'Chave da API de visao invalida ou sem permissao (401/403). Verifica AI_API_KEY e AI_FALLBACK_API_KEY no ambiente de deploy.'
  }
  if (status === 400 || status === 404) {
    return 'Modelo de visao indisponivel ou pedido invalido (400/404). Verifica AI_MODEL no ambiente de deploy.'
  }
  if (/timeout|aborted/i.test(raw)) {
    return 'O servico de analise nao respondeu dentro do tempo limite, mesmo apos varias tentativas automaticas. Tenta analisar novamente — falhas transitorias do free tier resolvem-se em segundos.'
  }
  return raw.slice(0, 220)
}

/* ================= Anti-reuso (hash) ================= */

// SHA-256 do binario do comprovativo. Comprovativos repetidos entre encomendas
// = sinal de fraude; a comparacao e feita no servidor ao registar o comprovativo.
export function computeProofHash(dataUrl: string): string | null {
  const m = dataUrl.match(/^data:[^;]+;base64,([\s\S]*)$/)
  if (!m) return null
  try {
    const bin = Buffer.from(m[1], 'base64')
    if (bin.length === 0) return null
    return createHash('sha256').update(bin).digest('hex')
  } catch {
    return null
  }
}

/* ================= Politica de aprovacao automatica ================= */

// Auto-liberacao so acontece quando TODOS os criterios passam. Qualquer
// divergencia manda a encomenda para revisao manual (comportamento seguro
// por defeito). Threshold por defeito conservador: erros de leitura do modelo
// sao comuns abaixo de 85. Cada produtor pode ajustar o seu limiar (70-100)
// no centro do Agente (User.agentMinConfidence).
export const AUTO_APPROVE_MIN_CONFIDENCE = 85

export type AutoApproveGate = { ok: boolean; reason: string }

function digitsOnly(v: string | null | undefined): string | null {
  if (!v) return null
  const d = v.replace(/\D/g, '')
  return d.length > 0 ? d : null
}

export function shouldAutoApprove(
  analysis: ProofAnalysis,
  expected: { totalKz: number; entity: string; reference: string },
  minConfidence: number = AUTO_APPROVE_MIN_CONFIDENCE,
): AutoApproveGate {
  if (!analysis.isPaymentProof) return { ok: false, reason: 'a imagem nao parece um comprovativo de pagamento' }
  if (analysis.verdict !== 'APPROVED') return { ok: false, reason: `veredicto da IA: ${analysis.verdict}` }
  if (analysis.confidence < minConfidence) {
    return { ok: false, reason: `confianca ${analysis.confidence} < ${minConfidence}` }
  }
  const amount = analysis.detected.amountKz
  if (amount == null) return { ok: false, reason: 'valor nao foi legivel no comprovativo' }
  if (amount !== expected.totalKz) return { ok: false, reason: `valor lido (${amount}) difere do esperado (${expected.totalKz})` }
  const refRead = digitsOnly(analysis.detected.reference)
  if (!refRead) return { ok: false, reason: 'referencia nao foi legivel no comprovativo' }
  if (refRead !== digitsOnly(expected.reference)) return { ok: false, reason: 'referencia lida difere da esperada' }
  const entRead = digitsOnly(analysis.detected.entity)
  const entExpected = digitsOnly(expected.entity)
  if (entRead && entExpected && entRead !== entExpected) return { ok: false, reason: 'entidade lida difere da esperada' }
  return { ok: true, reason: 'todos os criterios satisfeitos' }
}
