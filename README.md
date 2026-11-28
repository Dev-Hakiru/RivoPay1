# RIVO

Plataforma de venda de produtos digitais em Angola — checkout em Kwanzas (AOA), aprovação manual de comprovativos (Multicaixa Express, TPA, transferência), área de membros, order bumps, painel de produtor e de administrador.

## Stack

- **Next.js 16** (App Router) + **TypeScript 5**
- **Tailwind CSS 4** + **shadcn/ui** (New York) + **Lucide** icons
- **Prisma** + **PostgreSQL** (Supabase) com RLS nas tabelas de aplicação
- Auth por JWT (cookie + `Authorization: Bearer` fallback para iframes)

## Estrutura

```
src/app/api/        API routes (auth, produtos, encomendas, checkout, admin, upload…)
src/components/     views SPA (landing, auth, producer, checkout, admin…) + ui shadcn
src/lib/            auth, db (Prisma + auto-heal Supabase), client, payment-catalog
prisma/             schema (Supabase) + schema local SQLite + seed
supabase/migrations SQL de migração + RLS
scripts/            import/export de dados, db-push, criação de admins
```

## Variáveis de ambiente

| Variável | Descrição |
|---|---|
| `DATABASE_URL` | String de conexão PostgreSQL (Supabase pooler) |
| `AUTH_SECRET` | Segredo de assinatura dos JWT |

Exemplo em `.env.example`.

## Correr localmente

```bash
bun install
bunx prisma db push
bun run dev
```

## Criar conta de administrador

```bash
bun scripts/create-admin.mjs "Nome" "email@exemplo.com" "SenhaForte123!"
```

Idempotente: cria ou promove a conta existente para `ADMIN`.

## Dados de demonstração (opcional)

```bash
bun scripts/export-local-data.mjs   # exporta db/backup.json a partir da BD local
bun scripts/import-supabase.mjs     # importa backup.json para o Supabase
```

## Deploy (Vercel)

1. Importar o repositório em vercel.com/new
2. Definir `DATABASE_URL` e `AUTH_SECRET`
3. Build automático — `postinstall` executa `prisma generate`
