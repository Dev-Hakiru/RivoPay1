import { PrismaClient } from '@prisma/client'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Resolve a connection string da base de dados.
 *
 * Prioridade:
 *  1. DATABASE_URL do ambiente (deploy: start.sh; dev: shell).
 *     EXCETO se apontar para SQLite `file:` enquanto existir o ficheiro
 *     estável do Supabase — a plataforma reescreve .env para o SQLite
 *     padrão no fluxo de deploy, e este auto-heal evita que o servidor
 *     volte a uma base desatualizada.
 *  2. supabase/db-url.env — fonte de verdade da base remota (Supabase),
 *     mantida fora do alcance das reescritas da plataforma.
 *
 * No artefato de deploy o ficheiro estável não existe; o start.sh exporta
 * DATABASE_URL a partir de next-service-dist/.env embalado pelo build.sh.
 */
function resolveDatabaseUrl(): string | undefined {
  const fromEnv = process.env.DATABASE_URL
  const stablePath = join(process.cwd(), 'supabase', 'db-url.env')
  const hasStable = existsSync(stablePath)

  if (fromEnv && !(hasStable && fromEnv.startsWith('file:'))) {
    return fromEnv
  }

  if (hasStable) {
    const line = readFileSync(stablePath, 'utf-8')
      .split('\n')
      .find((l) => l.startsWith('DATABASE_URL='))
    const url = line?.slice('DATABASE_URL='.length).trim()
    if (url) return url
  }

  return fromEnv
}

const globalForPrisma = globalThis as unknown as {
  prisma: unknown
  prismaWarm: boolean | undefined
}

function isTransientDbError(e: unknown): boolean {
  const code = (e as { code?: string })?.code ?? ''
  // P1001/P1002: não alcança / timeout ao abrir a ligação (pooler idle-reaped).
  if (code === 'P1001' || code === 'P1002') return true
  const msg = String((e as Error)?.message ?? e)
  return /connection (reset|closed|refused|timed? out|terminated)|can't reach|ECONNRESET|EPIPE/i.test(
    msg
  )
}

const baseClient = new PrismaClient({
  datasourceUrl: resolveDatabaseUrl(),
  log: ['query'],
})

/**
 * Aquece a pool de ligações logo no arranque (só produção). O pooler do
 * Supabase re-aproveita ligações ociosas; sem warmup, o primeiro pedido
 * após o deploy pode falhar de forma intermitente (visto no deploy sim).
 */
async function warmDatabaseConnection(): Promise<void> {
  if (globalForPrisma.prismaWarm) return
  globalForPrisma.prismaWarm = true
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      await baseClient.$queryRaw`SELECT 1`
      return
    } catch {
      await new Promise((r) => setTimeout(r, 800))
    }
  }
}

if (process.env.NODE_ENV === 'production') {
  void warmDatabaseConnection()
}

/**
 * Retry automático para erros transitórios de ligação (pooler ocioso
 * re-aproveitado entre pedidos): 2 tentativas extra com backoff curto.
 */
export const db = baseClient.$extends({
  query: {
    async $allOperations({ args, query }) {
      let lastError: unknown
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          return await query(args)
        } catch (e) {
          lastError = e
          if (attempt === 2 || !isTransientDbError(e)) throw e
          await new Promise((r) => setTimeout(r, 350 * (attempt + 1)))
        }
      }
      throw lastError
    },
  },
})

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
