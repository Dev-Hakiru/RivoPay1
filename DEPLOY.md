# RivoPay — Guia de Deploy

## Stack

- **Frontend + API**: Next.js 16 (App Router)
- **Base de dados**: PostgreSQL (Supabase) via Prisma
- **Hosting**: Netlify (deteta Next.js automaticamente via `@netlify/plugin-nextjs`)

---

## 1. Base de dados (Supabase)

1. Cria um projeto em [supabase.com](https://supabase.com) (plano free serve)
2. Copia a connection string em **Project Settings → Database → Connection string → URI** (usa o **pooler**, porta `6543`)
3. O formato final deve ser:

```
postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true&connection_limit=1
```

> **Importante**: no hosting serverless (Netlify/Vercel) usa sempre a porta **6543** (pgbouncer).
> A porta 5432 destina-se apenas a migracoes locais (ex.: `prisma migrate`).

---

## 2. Deploy no Netlify

1. Faz push do repositorio para o GitHub
2. Em [app.netlify.com](https://app.netlify.com): **Add new site → Import an existing project** → escolhe o repositorio
3. O build command e o plugin sao detetados automaticamente pelo `netlify.toml` — nao alteres nada
4. Antes do primeiro deploy, adiciona as variaveis de ambiente (passo 3)

### Build local (verificacao)

```bash
bun install
bunx prisma generate
bun run build
```

---

## 3. Variaveis de ambiente (Netlify → Site configuration → Environment variables)

| Variavel | Obrigatoria | Valor de exemplo |
|---|---|---|
| `DATABASE_URL` | **Sim** | `postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true&connection_limit=1` |
| `NEXTAUTH_SECRET` | **Sim** | string aleatoria longa (`openssl rand -hex 32`) |
| `NEXTAUTH_URL` | **Sim** | `https://rivopay.netlify.app` (URL final do site) |
| `AI_API_KEY` | Para a IA | chave do Google AI Studio (aistudio.google.com) |
| `AI_BASE_URL` | Para a IA | `https://generativelanguage.googleapis.com/v1beta/openai` |
| `AI_MODEL` | Para a IA | `gemini-3.8-flash` (padrao) |

Depois de criar/alterar variaveis, faz sempre **Deploys → Trigger deploy → Deploy site** (variaveis novas so entram num deploy novo).

---

## 4. Migracoes (Prisma)

Para criar/atualizar as tabelas na base de producao, corre localmente apontando para a porta 5432 (direta, sem pgbouncer):

```bash
DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require" bunx prisma db push
```

---

## 5. Provedores de IA compativeis (analise de comprovativos)

A integracao usa a API OpenAI-compatible (`/chat/completions` com visao). Qualquer provedor abaixo funciona alterando so as env vars:

| Provedor | `AI_BASE_URL` | `AI_MODEL` |
|---|---|---|
| Google AI Studio (Gemini) — recomendado | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-3.8-flash` |
| Groq | `https://api.groq.com/openai/v1` | `meta-llama/llama-4-scout-17b-16e-instruct` |
| OpenRouter (modelos `:free`) | `https://openrouter.ai/api/v1` | ex. `google/gemini-3.8-flash-exp:free` |

### Como obter a chave do Gemini (gratis)

1. Entra em [aistudio.google.com](https://aistudio.google.com) com uma conta Google
2. Clica em **Get API key → Create API key**
3. Copia a chave (comeca por `AIza...`) e cola em `AI_API_KEY` no Netlify
4. O plano gratuito tem limites generosos (suficiente para analise de comprovativos)

---

## 6. Verificacao pos-deploy

```bash
# Site no ar
curl -I https://<teu-site>.netlify.app

# API viva (deve devolver {"user":null})
curl https://<teu-site>.netlify.app/api/auth/me

# Base de dados acessivel (credenciais falsas devem devolver 401)
curl -X POST https://<teu-site>.netlify.app/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"x@x.com","password":"x"}'
```

### Testar a IA em producao

Faz o fluxo de compra completo num produto real: checkout → enviar comprovativo (imagem) → na pagina de estado a analise IA dispara sozinha. O veredicto fica visivel no painel do produtor (encomenda → Analise IA). Se falhar, a resposta da API de analise inclui um campo `reason` com o motivo exato.
