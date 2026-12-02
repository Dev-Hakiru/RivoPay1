# DEPLOY — RivoPay fora da sandbox

Este guia cobre três caminhos: **Netlify** (corrigir o deploy atual), **Vercel** e
**domínio próprio em VPS**. A plataforma não tem dependências de serviços da
sandbox: tudo corre sobre Postgres (Supabase) — sessões, uploads (agora em
bytea na base de dados) e todas as rotas de API.

> Nota: os uploads de ficheiros (capas, comprovativos, ficheiros de entrega)
> foram migrados de disco para a base de dados Postgres. Isso torna o deploy
> serverless possível — em Netlify/Vercel o filesystem é read-only.

---

## 0. Variáveis de ambiente (a única obrigatória)

```bash
DATABASE_URL="postgresql://postgres.SEU_PROJECT_REF:PASSWORD@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true&connection_limit=1"
```

**Duas variantes da mesma URL — usa a certa conforme o contexto:**

| Contexto | Porto | Extras na URL |
|---|---|---|
| Runtime serverless (Netlify / Vercel) | **6543** (transaction pooler) | `?sslmode=require&pgbouncer=true&connection_limit=1` |
| Migrações (`db push`) e VPS / Node tradicional | **5432** (session pooler) | `?sslmode=require` |

- `postgres.SEU_PROJECT_REF` → user do pooler (Settings → Database → Connection pooling)
- `PASSWORD` → password da base de dados (nunca comitar; setar só no painel da Netlify/Vercel)
- Migrações por **não** usar a porta 6543: `prisma db push` precisa da 5432.

Não há outras variáveis obrigatórias. Nada de NEXTAUTH_*: a autenticação é
própria (cookie de sessão + scrypt) e guarda sessões na tabela `Session`.

### 0.1 Variáveis opcionais — IA de análise de comprovativos

A análise IA de comprovativos e a aprovação automática funcionam em qualquer
host quando uma API de visão compatível com OpenAI está configurada:

```bash
AI_API_KEY="tua-chave"                          # obrigatória para ativar
AI_BASE_URL="https://generativelanguage.googleapis.com/v1beta/openai"  # padrão
AI_MODEL="gemini-2.0-flash"                     # padrão
```

Provedores grátis testados no mesmo código (só mudam as duas últimas vars):

| Provedor | AI_BASE_URL | AI_MODEL sugerido |
|---|---|---|
| Google AI Studio (Gemini) — recomendado | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-2.0-flash` |
| Groq | `https://api.groq.com/openai/v1` | `meta-llama/llama-4-scout-17b-16e-instruct` |
| OpenRouter (modelos `:free`) | `https://openrouter.ai/api/v1` | ex. `google/gemini-2.0-flash-exp:free` |

Sem `AI_API_KEY`, a análise degrada graciosamente (503) e a aprovação
automática simplesmente nunca dispara — nada mais é afetado.

---

## 1. Netlify — corrigir o deploy atual (site roda, login falha)

O login falha porque as **rotas de API correm como Netlify Function sem a
`DATABASE_URL`** — sem ela, o Prisma lança erro em qualquer query e o `/api/auth/login`
devolve 500. Correção:

1. **Netlify Dashboard → o teu site → Site configuration → Environment variables**
2. Adicionar:
   - Key: `DATABASE_URL`
   - Value: a URL **serverless** (porta 6543 com `pgbouncer=true&connection_limit=1`, secção 0)
   - Scopes: marca todos os scopes (builds, functions, post-processing)
3. **Deploys → Trigger deploy → Clear cache and deploy site** (redeploy completo para
   a nova variável chegar às functions)
4. Verificar:
   - Entra no site, tenta login com credenciais reais.
   - Se falhar: DevTools → Network → pedido `login` → ver o status:
     - `500` → variável não chegou à function (confirma o passo 3 com "Clear cache")
     - `404` em `/api/...` → runtime do Next não aplicou o plugin (verifica que
       `netlify.toml` está no root do repo e que o build usa `npm run build`)
   - **Deploys → Functions** (ou Logs) mostra erros de runtime das functions em detalhe.

O repo já inclui `netlify.toml` (comando de build + plugin Next) e `.nvmrc`
(Node 22). O build corre `prisma generate && next build`.

---

## 2. Vercel (alternativa recomendada a curto prazo)

1. Aceder a https://vercel.com/new com a conta GitHub
2. **Import Git Repository → Dev-Hakiru/RivoPay1** → Import
3. Framework Preset: detecta **Next.js** automaticamente (não mudar)
4. Antes de clicar em Deploy, abrir **Environment Variables** e adicionar:
   - `DATABASE_URL` = URL serverless (6543 + `pgbouncer=true&connection_limit=1`)
5. **Deploy** (3–5 min)
6. Depois do primeiro deploy: **Settings → Domains** → o endereço
   `rivo-xxx.vercel.app` — usar esse domínio como URL pública
7. Para domínio próprio na Vercel: **Settings → Domains → Add** → inserir o
   domínio → criar no gestor de DNS os registos indicados:
   - Apex (`rivopay.com`): registo `A` → `76.76.21.21`
   - `www`: registo `CNAME` → `cname.vercel-dns.com`
8. TLS é automático (Let's Encrypt gerido pela Vercel)

---

## 3. Domínio próprio em VPS (controlo total, sem limites de serverless)

Requisitos: VPS Ubuntu/Debian (1 vCPU / 1 GB chega), Node 22, domínio apontado
para o IP da VPS.

### 3.1 Preparar o servidor

```bash
# Node 22
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git
```

### 3.2 Clonar e construir

```bash
cd /opt
sudo git clone https://github.com/Dev-Hakiru/RivoPay1.git rivopay
sudo chown -R $USER:$USER rivopay
cd rivopay

npm install

# .env com a URL de produção (porta 5432, SEM pgbouncer — Node tradicional
# mantém ligações persistentes)
cat > .env <<'EOF'
DATABASE_URL="postgresql://postgres.SEU_PROJECT_REF:PASSWORD@aws-0-eu-west-1.pooler.supabase.com:5432/postgres?sslmode=require"
EOF
chmod 600 .env

npm run build   # corre prisma generate && next build (standalone)
```

### 3.3 Serviço systemd

```bash
sudo tee /etc/systemd/system/rivopay.service >/dev/null <<'EOF'
[Unit]
Description=RivoPay (Next.js standalone)
After=network-online.target

[Service]
WorkingDirectory=/opt/rivopay
EnvironmentFile=/opt/rivopay/.env
Environment=NODE_ENV=production
Environment=PORT=3000
ExecStart=/usr/bin/node .next/standalone/server.js
Restart=always
RestartSec=3
User=ubuntu

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now rivopay
curl -I http://localhost:3000   # deve responder 200/307
```

> O standalone não copia `static`/`public` automaticamente — o `npm run build`
> deste repo já o faz (os `cp` no fim do script de build). Se copiares a pasta
> manualmente, lembra-te de `.next/standalone` precisar de `.next/static/` e
> `public/` dentro dela.

### 3.4 Proxy + TLS com Caddy

```bash
sudo apt-get install -y caddy

sudo tee /etc/caddy/Caddyfile >/dev/null <<'EOF'
SEUDOMINIO.com, www.SEUDOMINIO.com {
    reverse_proxy localhost:3000
}
EOF

sudo systemctl reload caddy
```

### 3.5 DNS

No gestor do domínio, criar registo `A` para `@` e `www` → IP público da VPS.
O Caddy emite o certificado TLS sozinho.

---

## 4. Verificação pós-deploy (qualquer que seja a plataforma)

1. Landing abre sem erro 500
2. **Registar conta → login → dashboard** (fluxo completo de sessão)
3. Criar produto com **upload de imagem de capa** (valida storage em Postgres)
4. Checkout de teste com **upload de comprovativo** (valida upload + leitura de ficheiros)
5. Descarregar um ficheiro de entrega numa encomenda aprovada

## 5. Limitações conhecidas fora da sandbox

- **Análise IA de comprovativos**: fora da sandbox funciona via API externa de
  visão (`AI_API_KEY` + `AI_BASE_URL` + `AI_MODEL`, secção 0.1). Sem chave,
  o botão devolve "A analise por IA falhou neste momento" (503) e nada mais é
  afetado. A **aprovação automática** (Definicoes → toggle no painel do
  produtor) só liberta encomendas com veredicto APPROVED, confiança ≥ 85%,
  valor e referência lidos da imagem conferindo com a encomenda, e imagem
  não-repetida (hash SHA-256); qualquer divergência cai na revisão manual.
- **Ficheiros grandes (~50 MB)**: em serverless (Netlify) a function tem timeout
  de 10 s; ficheiros até ~20 MB correm confortavelmente. Acima disso, usa VPS
  (sem limite) ou reduz o limite em `MAX_PRODUCT_FILE_BYTES`.
- **Base de dados**: os ficheiros ficam em bytea no Postgres — na tier free do
  Supabase (500 MB) convém monitorizar o uso em Settings → Usage.
- **Migrações de schema**: após mudanças em `prisma/schema.prisma`, correr
  `bun run db:push` (ou `npx prisma db push`) localmente com a URL 5432.
