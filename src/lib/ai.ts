// AI proof (comprovativo) analysis using the z-ai vision model.
// Backend only: the SDK must never be imported from client code.
import ZAI from 'z-ai-web-dev-sdk'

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
  MULTICAIXA: 'Multicaixa Express',
}

function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1] : text
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) throw new Error('Sem JSON na resposta do modelo.')
  return JSON.parse(candidate.slice(start, end + 1))
}

export async function analyzeProofImage(dataUrl: string, ctx: ProofContext): Promise<ProofAnalysis> {
  if (dataUrl.startsWith('data:image/svg')) {
    throw new Error('A analise IA suporta apenas imagens raster (JPG, PNG, WEBP). Pede ao comprador para reenviar em JPG ou PNG.')
  }
  const zai = await ZAI.create()
  const providerName = PROVIDER_NAMES[ctx.provider] ?? ctx.provider
  const prompt = [
    'Analisa esta imagem de comprovativo de pagamento por referencia (Angola).',
    `Contexto da encomenda #${ctx.orderNumber}:`,
    `- Valor esperado: ${ctx.expectedKz} Kz`,
    `- Entidade esperada: ${ctx.expectedEntity}`,
    `- Referencia esperada: ${ctx.expectedReference}`,
    `- Metodo: ${providerName}`,
    '',
    'Responde APENAS com um objeto JSON valido, sem markdown, com esta estrutura exata:',
    '{"verdict":"APPROVED|REJECTED|UNCERTAIN","confidence":0-100,"isPaymentProof":true|false,"summary":"1-2 frases em portugues de Angola","detected":{"amountKz":numero ou null,"entity":"texto ou null","reference":"texto ou null","provider":"texto ou null","date":"texto ou null"},"warnings":["lista de problemas"]}',
    '',
    'Regras de decisao:',
    '- APPROVED: e um comprovativo de pagamento e o valor e/ou a referencia visivel corresponde ao esperado.',
    '- REJECTED: os dados visiveis contradizem o esperado (valor diferente, referencia diferente, comprovativo de outra coisa).',
    '- UNCERTAIN: imagem ilegivel, incompleta, sem dados suficientes ou inconsistente.',
    '- Inclui warnings quando detectares diferenca de valor, diferenca de referencia, imagem editada, qualidade baixa ou dados ilegiveis.',
    '- confidence entre 0 e 100 reflete a certeza da analise.',
  ].join('\n')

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
