// TEMPORARIO: rota de diagnostico para listar os modelos disponiveis na
// conta do provedor de IA (Groq). Serve apenas para identificar o id atual
// do modelo de visao. REMOVER apos o diagnostico.
import { jsonError } from '@/lib/session'

export const dynamic = 'force-dynamic'

export async function GET() {
  const apiKey = process.env.AI_API_KEY
  if (!apiKey) return jsonError('AI_API_KEY nao configurada.', 503)
  const base = (process.env.AI_BASE_URL ?? 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/+$/, '')
  try {
    const res = await fetch(`${base}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10_000),
    })
    const text = await res.text()
    return Response.json({ status: res.status, body: text.slice(0, 12000) })
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'erro' }, { status: 500 })
  }
}
