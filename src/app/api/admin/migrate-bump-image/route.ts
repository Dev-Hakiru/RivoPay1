import { db } from '@/lib/db'

// TEMPORARIO — remover apos uso. O deploy serverless (Vercel) nao corre
// `prisma db push`, por isso esta rota protegida aplica a migracao da coluna
// OrderBump.imageUrl directamente na base de producao. O ALTER e idempotente
// (ADD COLUMN IF NOT EXISTS): pode correr varias vezes sem dano.
const TOKEN = 'f3a9c2e71b5d48609a27c4e8d1b63f05'

export async function POST(req: Request) {
  if ((req.headers.get('x-migrate-token') ?? '') !== TOKEN) {
    return Response.json({ error: 'nao autorizado' }, { status: 401 })
  }
  const action = new URL(req.url).searchParams.get('action') ?? 'migrate'
  try {
    if (action === 'migrate') {
      await db.$executeRawUnsafe('ALTER TABLE "OrderBump" ADD COLUMN IF NOT EXISTS "imageUrl" TEXT')
      const cols = await db.$queryRawUnsafe<{ column_name: string }[]>(
        "SELECT column_name FROM information_schema.columns WHERE table_name = 'OrderBump' ORDER BY ordinal_position",
      )
      return Response.json({ ok: true, columns: cols.map((c) => c.column_name) })
    }
    if (action === 'seed-bump') {
      // Insere um bump de teste com imageUrl para validar a leitura publica
      // (GET /api/products/<id>) sem precisar de sessao de produtor.
      const product = await db.product.findFirst({
        where: { OR: [{ id: 'smmbhQK2' }, { slug: 'smmbhQK2' }] },
        select: { id: true },
      })
      if (!product) return Response.json({ error: 'produto nao encontrado' }, { status: 404 })
      await db.$executeRawUnsafe(`DELETE FROM "OrderBump" WHERE id = 'rivotestbump'`)
      await db.$executeRawUnsafe(
        `INSERT INTO "OrderBump" (id, "productId", title, description, "imageUrl", "priceKz", active, "createdAt")
         VALUES ('rivotestbump', $1, 'BUMP TESTE IMAGEM', 'teste automatico da coluna', '/api/files/rivotestimage', 1000, true, now())`,
        product.id,
      )
      return Response.json({ ok: true, productId: product.id })
    }
    if (action === 'remove-bump') {
      await db.$executeRawUnsafe(`DELETE FROM "OrderBump" WHERE id = 'rivotestbump'`)
      return Response.json({ ok: true })
    }
    return Response.json({ error: 'accao desconhecida' }, { status: 400 })
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}
