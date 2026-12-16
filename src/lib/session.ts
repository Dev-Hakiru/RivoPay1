import { db } from '@/lib/db'
import { randomBytes, scryptSync, timingSafeEqual } from 'crypto'
import { cookies } from 'next/headers'
import { notifyUsers } from '@/lib/notify'

export const SESSION_COOKIE = 'rivo_session'

export class AuthError extends Error {
  status: number
  constructor(message: string, status = 401) {
    super(message)
    this.status = status
  }
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${hash}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':')
  if (!salt || !hash) return false
  const candidate = scryptSync(password, salt, 64)
  const expected = Buffer.from(hash, 'hex')
  return candidate.length === expected.length && timingSafeEqual(candidate, expected)
}

export function genToken(): string {
  return randomBytes(32).toString('hex')
}

export function genReference(): string {
  return String(Math.floor(100_000_000 + Math.random() * 900_000_000))
}

// Pretty checkout slug: unambiguous base62, 8 chars (used as ?p=<slug>).
const SLUG_ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function genSlug(): string {
  const bytes = randomBytes(8)
  let slug = ''
  for (const b of bytes) slug += SLUG_ALPHABET[b % SLUG_ALPHABET.length]
  return slug
}

export async function createSession(userId: string): Promise<string> {
  const token = genToken()
  const expiresAt = new Date(Date.now() + 30 * 24 * 3600 * 1000)
  await db.session.create({ data: { token, userId, expiresAt } })
  const jar = await cookies()
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    // 🔒 SEGURANÇA [VULN-COOKIE]: cookie de sessão nunca via HTTP em produção —
    // previne interceptação em rede aberta (CWE-614). Local dev (http) continua a funcionar.
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 30 * 24 * 3600,
  })
  return token
}

export async function destroySession(): Promise<void> {
  const jar = await cookies()
  const token = jar.get(SESSION_COOKIE)?.value
  if (token) {
    await db.session.deleteMany({ where: { token } })
  }
  jar.delete(SESSION_COOKIE)
}

export type SessionUser = {
  id: string
  name: string
  email: string
  phone: string | null
  role: string
  autoApproveAI: boolean
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies()
  const token = jar.get(SESSION_COOKIE)?.value
  if (!token) return null
  const session = await db.session.findUnique({
    where: { token },
    include: { user: true },
  })
  if (!session) return null
  if (session.expiresAt.getTime() < Date.now()) {
    await db.session.deleteMany({ where: { token } })
    return null
  }
  return {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    phone: session.user.phone,
    role: session.user.role,
    autoApproveAI: session.user.autoApproveAI,
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser()
  if (!user) throw new AuthError('Sessao invalida. Entra na tua conta.')
  return user
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser()
  if (user.role !== 'ADMIN') throw new AuthError('Acesso reservado ao administrador.', 403)
  return user
}

export function jsonError(message: string, status = 400) {
  return Response.json({ error: message }, { status })
}

export function handleRouteError(err: unknown) {
  if (err instanceof AuthError) return jsonError(err.message, err.status)
  console.error('[rivo:api]', err)
  return jsonError('Erro interno do servidor. Tenta novamente.', 500)
}

export const PLAN_PRICES: Record<string, number> = {
  STARTER: 5000,
  PRO: 12500,
  BUSINESS: 25000,
}

// Platform-fixed payment entities (single account for all producers).
export const RIVO_ENTITY: Record<string, string> = {
  PAYPAY: '10116',
  EKWANZA: '525',
}

// Fresh subscription state: expires stale ACTIVE subscriptions on read.
export async function getFreshSubscription(userId: string) {
  let sub = await db.subscription.findUnique({ where: { userId } })
  if (!sub) return null
  if ((sub.status === 'ACTIVE' || sub.status === 'TRIALING') && sub.expiresAt.getTime() < Date.now()) {
    sub = await db.subscription.update({
      where: { id: sub.id },
      data: { status: 'EXPIRED' },
    })
  }
  return sub
}

export async function activateSubscription(userId: string, plan: string, days = 30) {
  const expiresAt = new Date(Date.now() + days * 24 * 3600 * 1000)
  const normalizedPlan = ['STARTER', 'PRO', 'BUSINESS'].includes(plan) ? plan : 'STARTER'
  const existing = await db.subscription.findUnique({ where: { userId } })
  if (existing) {
    return db.subscription.update({
      where: { id: existing.id },
      data: { plan: normalizedPlan, status: 'ACTIVE', startedAt: new Date(), expiresAt },
    })
  }
  return db.subscription.create({
    data: { userId, plan: normalizedPlan, status: 'ACTIVE', expiresAt },
  })
}

export async function audit(actorId: string | null, action: string, meta?: unknown) {
  await db.auditLog.create({
    data: {
      actorId,
      action,
      meta: meta === undefined ? null : JSON.stringify(meta).slice(0, 2000),
    },
  })
}

export async function notifyAdmins(title: string, body: string, kind = 'SUBSCRIPTION') {
  const admins = await db.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } })
  if (admins.length === 0) return
  // Linha in-app + Web Push para todos os dispositivos de cada admin.
  await notifyUsers(admins.map((a) => ({ userId: a.id, title, body, kind })))
}
