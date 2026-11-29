# RIVO — Vende mais. Gere tudo num so lugar.

Plataforma SaaS para venda de produtos digitais em Angola, inspirada no modelo KuboPay: checkout por referencia (PayPay / E-Kwanza), comprovativo manual, aprovacao pelo vendedor e entrega automatica — sem comissao por venda, apenas mensalidade.

## Stack

- **Next.js 16** (App Router, SPA de rota unica `/`)
- **TypeScript** + **Tailwind CSS 4** + **shadcn/ui** (tema red-noir permanente)
- **Prisma ORM** + **SQLite** (ficheiro local `db/custom.db`)
- Sessoes httpOnly por cookie (`rivo_session`, 30 dias) e hash de password scrypt

## Funcionalidades

- **Produtores**: dashboard com metricas, produtos com capa/banner/ficheiro privado, order bumps, vendas com aprovacao/recusa de comprovativos, clientes agregados, tracking UTM + Meta Pixel + UTMify, integracoes de pagamento, assinatura por referencia
- **Checkout publico** (`/?p=<productId>`): oferta de saida com 50% validada no servidor, bumps com preco normal, entidade + referencia de 9 digitos, upload de comprovativo (imagem/PDF ate 10 MB)
- **Estado da encomenda** (`/?o=<orderId>`): actualizacao automatica a cada 15 s, entrega desbloqueada apos aprovacao
- **Consola de administrador**: vendedores, aprovacao de pagamentos de assinatura, relatorios de receita por plano, webhooks por plano, auditoria

## Comecar

```bash
bun install
bun run db:push          # cria db/custom.db a partir do schema Prisma
bun run prisma/seed.ts   # dados de demonstracao
bun run dev              # http://localhost:3000
```

### Contas de demonstracao (apos seed)

| Conta | Email | Password |
| --- | --- | --- |
| Administrador | `admin@rivo.ao` | `admin1234` |
| Produtor (plano Pro activo) | `demo@rivo.ao` | `demo1234` |
| Produtor (teste gratuito) | `carlos@rivo.ao` | `carlos1234` |

## Teste E2E de fumaca

```bash
bun run scripts/smoke.ts
```

Percorre 10 passos: login, catalogo, produto publico, oferta de saida, checkout com bump e UTM, envio de comprovativo, aprovacao pelo produtor, entrega, metricas e overview de administrador.

## Estrutura

```
src/
  app/page.tsx            # router SPA (?p= checkout, ?o= encomenda, resto por role)
  app/globals.css         # tema red-noir (Tailwind 4 @theme inline)
  app/api/                # 24 rotas REST (auth, produtos, checkout, encomendas, ...)
  components/rivo/        # landing, checkout, chrome, producer, admin, api client
  components/ui/          # componentes shadcn/ui
  lib/                    # db (Prisma), session (scrypt + cookies), rivo (constantes)
prisma/                   # schema SQLite + seed de demonstracao
scripts/smoke.ts          # teste E2E de fumaca
```

## Variaveis de ambiente

Copiar `.env.example` para `.env`:

```
DATABASE_URL=file:./db/custom.db
```
