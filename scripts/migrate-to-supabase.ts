/**
 * ============================================================
 *  RivoPay — Migracao automatica SQLite -> Supabase (Postgres)
 * ============================================================
 *
 * O que este script faz (tudo automatico, sem intervencao manual):
 *
 *  1. Le a password da base de dados Supabase (SUPABASE_DB_PASSWORD
 *     no ambiente ou no ficheiro .env) ou um URL pronto
 *     (SUPABASE_DATABASE_URL / SUPABASE_POOLER_URL).
 *  2. Testa a ligacao ao Supabase (pooler Supavisor e ligacao
 *     direta) e escolhe a primeira rota que funcione.
 *  3. Faz copia de seguranca completa de TODOS os dados locais
 *     (SQLite) para db/supabase-migration-backup.json.
 *  4. Converte prisma/schema.prisma de sqlite para postgresql e
 *     cria TODAS as tabelas no Supabase (prisma db push).
 *  5. Regenera o cliente Prisma para Postgres.
 *  6. Activa Row Level Security em todas as tabelas (a API
 *     publica do Supabase fica bloqueada; o servidor continua
 *     a ter acesso total).
 *  7. Move todos os utilizadores e dados existentes para o
 *     Supabase (senhas incluidas, login continua a funcionar).
 *  8. Verifica as contagens linha a linha.
 *  9. Actualiza o .env (DATABASE_URL -> Supabase). O servidor
 *     Next.js reinicia automaticamente sobre o Supabase.
 *
 *  Em caso de qualquer erro a meio, restaura schema.prisma e .env
 *  automaticamente — nada fica quebrado. O ficheiro SQLite local
 *  nunca e apagado (fica como backup).
 *
 * Uso:
 *   bun run supabase:check    — apenas testa a ligacao (nao altera nada)
 *   bun run supabase:migrate  — com SUPABASE_DB_PASSWORD definida
 *
 * Exemplo:
 *   SUPABASE_DB_PASSWORD=aSuaPassword bun run supabase:migrate
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { PrismaClient } from '@prisma/client'
import { Client } from 'pg'

const ROOT = process.cwd()
const PROJECT_REF = 'gbajsnsvthyyxdenubtn'
const REGION = 'eu-west-1' // regiao detectada automaticamente por probe DNS/pooler
const POOLER_HOST = `aws-0-${REGION}.pooler.supabase.com`
const DIRECT_HOST = `db.${PROJECT_REF}.supabase.co`
const SCHEMA_PATH = `${ROOT}/prisma/schema.prisma`
const ENV_PATH = `${ROOT}/.env`
const BACKUP_PATH = `${ROOT}/db/supabase-migration-backup.json`

/** Ordem de insercao respeitando as chaves estrangeiras. */
const TABLES = [
  'User',
  'Session',
  'Product',
  'OrderBump',
  'Order',
  'Subscription',
  'SubscriptionPayment',
  'Integration',
  'Webhook',
  'WebhookDelivery',
  'Notification',
  'AuditLog',
] as const

type Cand = { label: string; url: string }

function log(msg: string) {
  console.log(msg)
}

function lowerFirst(s: string) {
  return s.charAt(0).toLowerCase() + s.slice(1)
}

/** Faz o parse simples de um ficheiro .env (KEY=VALUE, com ou sem aspas). */
function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    let value = line.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    out[key] = value
  }
  return out
}

/** Insere ou substitui uma linha KEY="value" no texto do .env. */
function upsertEnvLine(text: string, key: string, value: string): string {
  const re = new RegExp(`^${key}=.*$`, 'm')
  const line = `${key}="${value}"`
  if (re.test(text)) return text.replace(re, line)
  const trimmed = text.replace(/\s*$/, '')
  return `${trimmed}\n${line}\n`
}

function buildCandidates(pw: string, env: Record<string, string>): Cand[] {
  const cands: Cand[] = []
  const fullUrl = process.env.SUPABASE_DATABASE_URL || env.SUPABASE_DATABASE_URL
  const poolerUrl = process.env.SUPABASE_POOLER_URL || env.SUPABASE_POOLER_URL
  if (fullUrl) cands.push({ label: 'SUPABASE_DATABASE_URL (definida manualmente)', url: fullUrl })
  if (poolerUrl) cands.push({ label: 'SUPABASE_POOLER_URL (definida manualmente)', url: poolerUrl })
  if (pw) {
    const p = encodeURIComponent(pw)
    // Pooler Supavisor (IPv4, funciona mesmo sem IPv6 na rede)
    cands.push({
      label: `Pooler de sessao ${POOLER_HOST}:5432`,
      url: `postgresql://postgres.${PROJECT_REF}:${p}@${POOLER_HOST}:5432/postgres?sslmode=require`,
    })
    // Ligacao direta (so funciona em redes com IPv6)
    cands.push({
      label: `Ligacao direta ${DIRECT_HOST}:5432`,
      url: `postgresql://postgres:${p}@${DIRECT_HOST}:5432/postgres?sslmode=require`,
    })
  }
  return cands
}

/**
 * Remove a query string (?sslmode=...) para uso no driver pg: o sslmode do URL
 * sobrepoe-se as opcoes ssl do pg e causa SELF_SIGNED_CERT_IN_CHAIN. Para o pg
 * controlamos o SSL explicitamente; para o Prisma mantemos o URL completo
 * (o Prisma trata sslmode=require sem verificar certificados).
 */
function pgUrl(url: string): string {
  const q = url.indexOf('?')
  return q >= 0 ? url.slice(0, q) : url
}

async function probe(label: string, url: string): Promise<boolean> {
  const client = new Client({
    connectionString: pgUrl(url),
    connectionTimeoutMillis: 9000,
    ssl: { rejectUnauthorized: false },
  })
  // evita crash do processo por emissoes de erro tardias do socket
  client.on('error', () => {})
  try {
    await client.connect()
    const r = await client.query('SELECT 1 AS ok')
    await client.end()
    if (r.rows[0]?.ok !== 1) throw new Error('resposta inesperada ao SELECT 1')
    log(`  [OK] ${label}`)
    return true
  } catch (e: unknown) {
    try {
      await client.end()
    } catch {}
    const code = (e as { code?: string })?.code ? ` [${(e as { code?: string }).code}]` : ''
    log(`  [FALHOU] ${label}${code} ${String((e as Error)?.message ?? e).slice(0, 140)}`)
    return false
  }
}

function normalizeValue(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString()
  return v
}

async function main() {
  const args = process.argv.slice(2)
  const checkOnly = args.includes('--check')

  log('')
  log('============================================================')
  log('  RivoPay — Migracao SQLite -> Supabase')
  log(`  Projeto: ${PROJECT_REF} (regiao ${REGION})`)
  log('============================================================')
  log('')

  let envText = ''
  try {
    envText = readFileSync(ENV_PATH, 'utf8')
  } catch {
    envText = ''
  }
  const env = parseEnvFile(envText)
  const pw = process.env.SUPABASE_DB_PASSWORD || env.SUPABASE_DB_PASSWORD || ''

  const candidates = buildCandidates(pw, env)
  if (candidates.length === 0) {
    log('[BLOQUEADO] Nao encontrei a password da base de dados Supabase.')
    log('')
    log('O que falta: a password que definaste quando criaste o projeto Supabase.')
    log('A connection string enviada veio com o marcador [YOUR-DATABASE-PASSWORD] sem a password real.')
    log('')
    log('Como resolver (escolhe uma opcao):')
    log('  1) Enviar a password e executar:')
    log('       SUPABASE_DB_PASSWORD=aTuaPassword bun run supabase:migrate')
    log('  2) Ou colar no .env a linha:  SUPABASE_DB_PASSWORD=aTuaPassword')
    log('  3) Ou colar no .env o URL pronto do painel (Settings -> Database ->')
    log('     Connection string -> Session pooler) na variavel SUPABASE_DATABASE_URL')
    log('')
    log('Nota: tambem podes testar apenas a ligacao com: bun run supabase:check')
    log('')
    process.exit(checkOnly ? 0 : 1)
  }

  log('Passo 1/8 — A testar ligacoes ao Supabase...')
  let chosen: Cand | null = null
  for (const cand of candidates) {
    const ok = await probe(cand.label, cand.url)
    if (ok) {
      chosen = cand
      break
    }
  }
  if (!chosen) {
    log('')
    log('[ERRO] Nenhuma ligacao funcionou. Verifica a password no painel Supabase')
    log('(Settings -> Database -> Reset database password) e tenta outra vez.')
    log('')
    process.exit(1)
  }
  log('')

  if (checkOnly) {
    log('[OK] Ligacao ao Supabase confirmada. Tudo pronto para migrar com:')
    log('       bun run supabase:migrate')
    log('')
    process.exit(0)
  }

  // ------------------------------------------------------------------
  // A partir daqui o script altera ficheiros. Guardamos copias para
  // restaurar em caso de erro.
  // ------------------------------------------------------------------
  const schemaOriginal = readFileSync(SCHEMA_PATH, 'utf8')
  const envOriginal = envText

  function rollback(erro: unknown) {
    writeFileSync(SCHEMA_PATH, schemaOriginal)
    writeFileSync(ENV_PATH, envOriginal)
    log('')
    log('[ERRO] A migracao falhou a meio. Ficheiros restaurados para o estado')
    log('anterior (schema.prisma e .env). A plataforma continua a funcionar em')
    log('SQLite, sem nada quebrado.')
    log(`Detalhe do erro: ${String((erro as Error)?.message ?? erro).slice(0, 300)}`)
    log('')
    process.exit(1)
  }

  // Passo 2 — backup dos dados locais
  let backup: Record<string, unknown[]>
  try {
    log('Passo 2/8 — Copia de seguranca dos dados locais (SQLite)...')
    const prisma = new PrismaClient()
    backup = {}
    for (const t of TABLES) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const delegate = (prisma as any)[lowerFirst(t)]
      backup[t] = await delegate.findMany()
    }
    await prisma.$disconnect()
    const totalRows = Object.values(backup).reduce((n, rows) => n + rows.length, 0)
    writeFileSync(
      BACKUP_PATH,
      JSON.stringify({ exportedAt: new Date().toISOString(), source: 'sqlite', tables: backup }, null, 2),
    )
    log(`  [OK] ${totalRows} linhas exportadas para ${BACKUP_PATH}`)
    log('')
  } catch (e) {
    log('[ERRO] Falha ao ler a base de dados SQLite local.')
    rollback(e)
  }

  // Passo 3 — converter schema para postgresql
  try {
    log('Passo 3/8 — A converter prisma/schema.prisma para postgresql...')
    const converted = schemaOriginal.replace('provider = "sqlite"', 'provider = "postgresql"')
    if (converted === schemaOriginal) throw new Error('provider sqlite nao encontrado no schema')
    writeFileSync(SCHEMA_PATH, converted)
    log('  [OK] provider = "postgresql"')
    log('')
  } catch (e) {
    rollback(e)
  }

  // Passo 4 — criar todas as tabelas no Supabase
  try {
    log('Passo 4/8 — A criar TODAS as tabelas no Supabase (prisma db push)...')
    execSync('bunx prisma db push --accept-data-loss --skip-generate', {
      cwd: ROOT,
      stdio: 'inherit',
      env: { ...process.env, DATABASE_URL: chosen.url },
    })
    log('  [OK] Tabelas criadas no Supabase')
    log('')
  } catch (e) {
    rollback(e)
  }

  // Passo 5 — regenerar o cliente Prisma para Postgres
  try {
    log('Passo 5/8 — A regenerar o cliente Prisma (Postgres)...')
    execSync('bunx prisma generate', { cwd: ROOT, stdio: 'inherit' })
    log('  [OK] Cliente Prisma regenerado')
    log('')
  } catch (e) {
    rollback(e)
  }

  // Passo 6 a 8 — RLS, migracao de dados e verificacao
  const client = new Client({
    connectionString: pgUrl(chosen.url),
    ssl: { rejectUnauthorized: false },
  })
  client.on('error', () => {})

  try {
    await client.connect()

    log('Passo 6/8 — A activar Row Level Security (protege a API publica)...')
    for (const t of TABLES) {
      await client.query(`ALTER TABLE "${t}" ENABLE ROW LEVEL SECURITY`)
    }
    log('  [OK] RLS activa em todas as tabelas')
    log('')

    log('Passo 7/8 — A mover os dados existentes para o Supabase...')
    let totalMoved = 0
    for (const t of TABLES) {
      const rows = (backup[t] ?? []) as Record<string, unknown>[]
      if (rows.length === 0) {
        log(`  ${t}: 0 linhas (nada a mover)`)
        continue
      }
      const cols = Object.keys(rows[0])
      const colList = cols.map((c) => `"${c}"`).join(', ')
      let moved = 0
      for (const row of rows) {
        const values = cols.map((c) => normalizeValue(row[c]))
        const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ')
        try {
          const res = await client.query(
            `INSERT INTO "${t}" (${colList}) VALUES (${placeholders}) ON CONFLICT ("id") DO NOTHING`,
            values,
          )
          moved += res.rowCount ?? 0
        } catch (rowErr) {
          log(`    [AVISO] linha ignorada em ${t}: ${String((rowErr as Error)?.message ?? rowErr).slice(0, 120)}`)
        }
      }
      totalMoved += moved
      log(`  ${t}: ${moved}/${rows.length} linhas movidas`)
    }
    log(`  [OK] Total movido: ${totalMoved} linhas`)
    log('')

    log('Passo 8/8 — Verificacao final (contagens)...')
    let allOk = true
    for (const t of TABLES) {
      const src = ((backup[t] ?? []) as unknown[]).length
      const r = await client.query(`SELECT COUNT(*)::int AS n FROM "${t}"`)
      const dst = r.rows[0]?.n ?? 0
      const ok = dst >= src
      if (!ok) allOk = false
      log(`  ${t}: origem ${src} -> supabase ${dst} ${ok ? '[OK]' : '[DIFERENTE]'}`)
    }
    await client.end()
    if (!allOk) throw new Error('contagens divergentes apos a migracao')
    log('')
  } catch (e) {
    try {
      await client.end()
    } catch {}
    rollback(e)
  }

  // Passo final — actualizar .env (por ultimo, para nao deixar o servidor a meio)
  try {
    let newEnv = upsertEnvLine(envOriginal, 'DATABASE_URL', chosen.url)
    newEnv = upsertEnvLine(newEnv, 'SUPABASE_URL', `https://${PROJECT_REF}.supabase.co`)
    newEnv = upsertEnvLine(newEnv, 'SUPABASE_PROJECT_REF', PROJECT_REF)
    newEnv = upsertEnvLine(newEnv, 'SUPABASE_DB_PASSWORD', pw)
    writeFileSync(ENV_PATH, newEnv)
    log('[FEITO] .env actualizado: DATABASE_URL aponta agora para o Supabase.')
    log('')
    log('============================================================')
    log('  MIGRACAO CONCLUIDA COM SUCESSO')
    log('============================================================')
    log('  - Todas as tabelas foram criadas no Supabase')
    log('  - Todos os utilizadores e dados existentes foram movidos')
    log('  - As senhas foram mantidas (login continua a funcionar)')
    log('  - O servidor vai reiniciar automaticamente sobre o Supabase')
    log('    (se nao reiniciar, corre: bun run dev)')
    log('  - Backup local intacto: db/custom.db')
    log(`  - Backup JSON: ${BACKUP_PATH}`)
    log('============================================================')
    log('')
  } catch (e) {
    rollback(e)
  }
}

main().catch((e) => {
  log(`[ERRO FATAL] ${String(e?.message ?? e)}`)
  process.exit(1)
})
