// 🔒 SEGURANÇA [VULN-BRUTE]: rate limiting em memória para endpoints sensíveis
// (login, registo). Em serverless cada instância tem a sua memória — não é um
// limite global, mas eleva o custo de força-bruta e rebaixa rajadas por
// instância quente (Lei 3). Com binário persistente (VPS) passa a ser global.
const buckets = new Map<string, { count: number; resetAt: number }>()

// Housekeeping para o Map não crescer indefinidamente.
function sweep(now: number) {
  if (buckets.size < 10_000) return
  for (const [k, v] of buckets) {
    if (v.resetAt <= now) buckets.delete(k)
  }
}

export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now()
  sweep(now)
  const b = buckets.get(key)
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return true
  }
  if (b.count >= max) return false
  b.count += 1
  return true
}

// IP do cliente atrás de proxy/CDN (Netlify/Vercel populam x-forwarded-for).
export function clientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for')
  if (fwd) return fwd.split(',')[0].trim()
  return req.headers.get('x-real-ip') ?? 'desconhecido'
}
