#!/bin/sh
# Wrapper para `prisma db push` que garante uma DATABASE_URL compatível com o
# provider do schema.
#
# Porquê: o fluxo da plataforma (dev.sh / publish) reescreve o .env do projecto
# para o SQLite padrão. Com o schema PostgreSQL do Supabase, o `prisma db push`
# original falhava com validação de provider/URL e quebrava o deploy
# ("houve um problema na implantação do código").
#
# Regras:
#  - Schema postgresql: se a DATABASE_URL herdada não for postgres (ex.: .env
#    reescrito pela plataforma), substituir pela fonte estável
#    supabase/db-url.env. Se já for postgres, respeitar.
#  - Schema sqlite: honrar qualquer DATABASE_URL explícita (ex.: o packaging
#    do database-runtime-build.sh aponta para o ficheiro do artefacto).
set -e

cd "$(dirname "$0")/.." || exit 1

if grep -Eq 'provider[[:space:]]*=[[:space:]]*"postgresql"' prisma/schema.prisma 2>/dev/null; then
    PROVIDER="postgres"
else
    PROVIDER="sqlite"
fi

if [ "$PROVIDER" = "postgres" ] && [ -f supabase/db-url.env ]; then
    _STABLE_URL=$(grep -E '^DATABASE_URL=' supabase/db-url.env | head -1 | cut -d= -f2- | tr -d '\r')
    if [ -n "$_STABLE_URL" ]; then
        case "${DATABASE_URL:-}" in
            postgresql://* | postgres://*) ;;
            *) export DATABASE_URL="$_STABLE_URL" ;;
        esac
    fi
fi

exec bunx prisma db push --accept-data-loss
