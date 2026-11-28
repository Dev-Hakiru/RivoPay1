# Como publicar o RIVO na web

## 1. Publicar este código no teu repo GitHub (Dev-Hakiru/RivoPay1)

Dentro da pasta `rivo` extraída, executa (uma linha de cada vez):

```bash
git init
git add .
git commit -m "RIVO — primeira versão completa"
git branch -M main
git remote add origin https://github.com/Dev-Hakiru/RivoPay1.git
git push -u origin main
```

Nota: se o git pedir credenciais, usa o teu username e um **Personal Access Token** (GitHub → Settings → Developer settings → Tokens → Generate new token, com permissão `Contents: Read and write`), não a password da conta.

O `.gitignore` já exclui automaticamente os segredos (`.env`, `.env-segredos-local.txt`, `supabase/db-url.env`) e lixo de desenvolvimento — podes usar `git add .` sem medo.

## 2. Colocar no ar (Vercel — grátis)

1. Entra em https://vercel.com com a tua conta GitHub.
2. **Add New → Project** → importa o repositório `RivoPay1`.
3. Em **Environment Variables** adiciona:
   - `DATABASE_URL` = valor que está em `.env-segredos-local.txt`
   - `AUTH_SECRET` = cria um segredo longo qualquer (ex.: `rivo-prod-` seguido de uma sequência aleatória grande)
4. Clica **Deploy**. Em 2–3 minutos terás um URL público (ex.: `https://rivo-xxx.vercel.app`).
5. (Opcional) Em Settings → Domains podes juntar um domínio próprio.

## 3. Base de dados

- O projeto já está ligado ao Supabase (PostgreSQL). A connection string está em `.env-segredos-local.txt` (e no painel do Supabase → Project Settings → Database → Connection string → Pooler).
- NÃO publiques `.env-segredos-local.txt` no GitHub (o `.gitignore` já o ignora).

## O que está dentro deste pacote

- Código completo do projeto (`src/`, `prisma/`, `supabase/`, `scripts/`, configurações)
- Ícones e imagens (`public/`, incluindo os `.png` do PWA) e os ficheiros carregados (`public/uploads/`)
- `.env-segredos-local.txt` — credenciais só para ti (ignorado pelo git)
- `COMO-PUBLICAR.md` — este guia
