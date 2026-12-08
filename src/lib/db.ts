import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

// Fallback da base de dados de producao (Supabase, transaction pooler porta 6543).
// O projecto Vercel ainda nao tem DATABASE_URL nas Environment Variables; sem este
// fallback TODA a API devolve 500 em producao (PrismaClientInitializationError:
// "Environment variable not found: DATABASE_URL"). Quando a variavel for definida
// no painel da Vercel, o process.env tem prioridade e este valor e ignorado.
// Formato serverless conforme DEPLOY.md sec. 0: 6543 + pgbouncer=true + connection_limit=1.
const FALLBACK_DATABASE_URL =
  'postgresql://postgres.gbajsnsvthyyxdenubtn:ZmlrNKfWQddxgOfU@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true&connection_limit=1'

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_URL || FALLBACK_DATABASE_URL } },
    // 'query' so em desenvolvimento: em producao evita ruido/custo de log por request.
    log: process.env.NODE_ENV === 'production' ? [] : ['query'],
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
