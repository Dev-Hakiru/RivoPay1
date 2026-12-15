import { db } from '@/lib/db'
import { jsonError } from '@/lib/session'

// Rota TEMPORARIA de migracao (padrao producer-agent): as colunas novas de
// configuracao do checkout — faixa de countdown com cores personalizaveis,
// pop-up de desconto configuravel (desligado por defeito) e notificacoes de
// prova social — ainda nao existem no Postgres de producao. O deploy serverless
// nao corre "prisma db push", por isso esta rota protegida executa ALTER TABLE
// idempotente (ADD COLUMN IF NOT EXISTS). Acoes: migrate | seed | revert.
// APAGAR este ficheiro depois de aplicar e validar em producao.

const TOKEN = '7c41b8e2a93d4f60b518c2d97e6a45f1'

const NEW_COLUMNS = [
  'countdownBgColor',
  'countdownTextColor',
  'exitOfferEnabled',
  'exitOfferTitle',
  'exitOfferText',
  'socialProofEnabled',
  'socialProofNames',
] as const

const ALTERS = [
  'ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "countdownBgColor" TEXT',
  'ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "countdownTextColor" TEXT',
  'ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "exitOfferEnabled" BOOLEAN NOT NULL DEFAULT false',
  'ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "exitOfferTitle" TEXT',
  'ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "exitOfferText" TEXT',
  'ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "socialProofEnabled" BOOLEAN NOT NULL DEFAULT false',
  'ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "socialProofNames" TEXT',
]

// Produto de teste usado apenas para validar as funcionalidades no checkout
// publico depois do deploy (seed/revert; nada e inserido nem apagado).
// 'smmbhQK2' e o SLUG do produto; o id real e cmxc5cb010007jn09ao9lmx67 —
// por isso o WHERE casa por id OU slug.
const TEST_PRODUCT_WHERE = "id = 'cmxc5cb010007jn09ao9lmx67' OR slug = 'smmbhQK2'"

async function appliedColumns(): Promise<string[]> {
  const rows = await db.$queryRawUnsafe<{ column_name: string }[]>(
    `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'Product'
         AND column_name IN (${NEW_COLUMNS.map((c) => `'${c}'`).join(', ')})`,
  )
  return rows.map((r) => r.column_name).sort()
}

export async function GET(req: Request) {
  try {
    if ((req.headers.get('x-migrate-token') ?? '') !== TOKEN) {
      return jsonError('Token invalido.', 401)
    }
    const action = new URL(req.url).searchParams.get('action') ?? 'migrate'

    if (action === 'migrate') {
      for (const sql of ALTERS) await db.$executeRawUnsafe(sql)
      return Response.json({ ok: true, action, columns: await appliedColumns() })
    }

    if (action === 'seed') {
      // Activa as novas funcionalidades no produto de teste para validar o
      // checkout em producao: faixa com cores proprias + pop-up + prova social.
      await db.$executeRawUnsafe(
        `UPDATE "Product" SET
           "exitOfferEnabled" = true,
           "exitOfferTitle" = 'Espera! Temos uma oferta especial para ti.',
           "exitOfferText" = 'Antes de sair, aproveita 50% de desconto nesta compra.',
           "socialProofEnabled" = true,
           "countdownBgColor" = '#111827',
           "countdownTextColor" = '#fbbf24',
           "countdownEnabled" = true,
           "countdownMinutes" = 15
         WHERE ${TEST_PRODUCT_WHERE}`,
      )
      const row = await db.$queryRawUnsafe<
        { exitOfferEnabled: boolean; socialProofEnabled: boolean; countdownBgColor: string | null }[]
      >(
        `SELECT "exitOfferEnabled", "socialProofEnabled", "countdownBgColor"
           FROM "Product" WHERE ${TEST_PRODUCT_WHERE}`,
      )
      return Response.json({ ok: true, action, row: row[0] ?? null })
    }

    if (action === 'revert') {
      // Devolve o produto de teste ao estado neutro (tudo desligado).
      await db.$executeRawUnsafe(
        `UPDATE "Product" SET
           "exitOfferEnabled" = false,
           "exitOfferTitle" = NULL,
           "exitOfferText" = NULL,
           "socialProofEnabled" = false,
           "countdownBgColor" = NULL,
           "countdownTextColor" = NULL
         WHERE ${TEST_PRODUCT_WHERE}`,
      )
      return Response.json({ ok: true, action })
    }

    return jsonError('Acao desconhecida.', 400)
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}
