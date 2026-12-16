// Web Push (PWA instalavel) — mecanica de envio no servidor.
// Backend only: never import this from client code.
//
// Arquitetura:
//   - Chaves VAPID sao geradas na 1.a utilizacao e guardadas na tabela Setting
//     (key "push_vapid") — sobrevivem a deploys sem configuracao manual de env.
//   - As tabelas Setting/PushSubscription sao criadas de forma preguicosa e
//     idempotente (CREATE TABLE IF NOT EXISTS) na primeira chamada de cada
//     instancia serverless. Assim a feature entra em producao sem precisar de
//     correr migracao externa contra o Postgres (Vercel/Supabase).
//   - Envio: web-push (AES128GCM + JWT VAPID). Subscricoes mortas (404/410)
//     sao apagadas automaticamente. Nada disto lanca excecoes para o fluxo de
//     negocios: notificacoes sao best-effort por definicao.
// web-push e CommonJS: namespace import (sem default) para funcionar no
// bundler do Next — as funcoes (generateVAPIDKeys, sendNotification) ficam
// todas no namespace.
import * as webpush from 'web-push'
import { db } from '@/lib/db'

const VAPID_SETTING_KEY = 'push_vapid'

export type VapidKeys = { publicKey: string; privateKey: string }

export type PushPayload = {
  title: string
  body?: string
  // URL aberta ao tocar na notificacao (sempre relativa).
  url?: string
  // Agrupa notificacoes do mesmo tipo: substitui a anterior em vez de empilhar.
  tag?: string
}

let vapidCache: VapidKeys | null = null
let tablesPromise: Promise<void> | null = null

async function createTables(): Promise<void> {
  // Espelha exatamente os models Setting/PushSubscription do schema.prisma.
  // TIMESTAMP(3) e o default do Prisma; os defaults cuid()/now() sao
  // resolvidos pelo cliente Prisma, nao pela base de dados.
  await db.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS "Setting" (
      "key" TEXT NOT NULL PRIMARY KEY,
      "value" TEXT NOT NULL,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
  )
  await db.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS "PushSubscription" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "userId" TEXT NOT NULL,
      "endpoint" TEXT NOT NULL,
      "p256dh" TEXT NOT NULL,
      "auth" TEXT NOT NULL,
      "userAgent" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
    )`,
  )
  await db.$executeRawUnsafe(
    `CREATE UNIQUE INDEX IF NOT EXISTS "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint")`,
  )
}

// Idempotente e uma vez por instancia; se falhar (ex.: DB momentaneamente
// indisponivel) a proxima chamada volta a tentar.
export function ensurePushTablesOnce(): Promise<void> {
  if (!tablesPromise) {
    tablesPromise = createTables().catch((e) => {
      tablesPromise = null
      throw e
    })
  }
  return tablesPromise
}

async function getVapidKeys(): Promise<VapidKeys> {
  await ensurePushTablesOnce()
  if (vapidCache) return vapidCache
  const row = await db.setting.findUnique({ where: { key: VAPID_SETTING_KEY } })
  if (row) {
    const parsed = JSON.parse(row.value) as VapidKeys
    if (parsed?.publicKey && parsed?.privateKey) {
      vapidCache = parsed
      return parsed
    }
  }
  // Primeira execucao no ambiente: gera o par e persiste.
  const keys = webpush.generateVAPIDKeys()
  await db.setting.upsert({
    where: { key: VAPID_SETTING_KEY },
    update: { value: JSON.stringify(keys) },
    create: { key: VAPID_SETTING_KEY, value: JSON.stringify(keys) },
  })
  vapidCache = keys
  return keys
}

// Para a rota /api/push/config: a chave publica vai para o browser.
export async function getVapidPublicKey(): Promise<string> {
  return (await getVapidKeys()).publicKey
}

// Envia a payload para todos os dispositivos ativos do utilizador.
// Best-effort total: falhas de envio sao logadas, nunca propagadas.
export async function sendPushToUser(userId: string, payload: PushPayload): Promise<void> {
  try {
    await ensurePushTablesOnce()
    const subs = await db.pushSubscription.findMany({ where: { userId } })
    if (subs.length === 0) return
    const keys = await getVapidKeys()
    const subject = process.env.PUSH_VAPID_SUBJECT || 'mailto:suporte@rivopay.app'
    const payloadStr = JSON.stringify(payload)
    await Promise.allSettled(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            payloadStr,
            { vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey } },
          )
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode
          // 404/410 = subscricao expirada (browser limpo, app desinstalada):
          // apagar para nao acumular lixo nem abrandar envios futuros.
          if (status === 404 || status === 410) {
            await db.pushSubscription.deleteMany({ where: { endpoint: s.endpoint } }).catch(() => {})
            return
          }
          console.error('[rivo:push]', `envio falhou (status ${status ?? '?'}):`, e instanceof Error ? e.message : e)
        }
      }),
    )
  } catch (e) {
    console.error('[rivo:push]', 'sendPushToUser falhou:', e instanceof Error ? e.message : e)
  }
}
