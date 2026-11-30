// RIVO bootstrap seed — run with: bun prisma/seed.ts
// Creates ONLY the main admin account. No fictitious/demo data:
// producers register themselves through the signup flow.
import { PrismaClient } from '@prisma/client'
import { randomBytes, scryptSync } from 'crypto'

const db = new PrismaClient()

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${hash}`
}

const MAIN_ADMIN = {
  name: 'Braulio Rui',
  email: 'brauliorui41@gmail.com',
  phone: null,
  password: '@Hakiru007',
}

async function main() {
  console.log('Limpando base...')
  await db.auditLog.deleteMany()
  await db.notification.deleteMany()
  await db.webhookDelivery.deleteMany()
  await db.webhook.deleteMany()
  await db.subscriptionPayment.deleteMany()
  await db.subscription.deleteMany()
  await db.order.deleteMany()
  await db.orderBump.deleteMany()
  await db.product.deleteMany()
  await db.integration.deleteMany()
  await db.session.deleteMany()
  await db.user.deleteMany()

  console.log('Criando conta do admin principal...')
  const admin = await db.user.create({
    data: {
      name: MAIN_ADMIN.name,
      email: MAIN_ADMIN.email,
      phone: MAIN_ADMIN.phone,
      passwordHash: hashPassword(MAIN_ADMIN.password),
      role: 'ADMIN',
    },
  })

  console.log('Bootstrap concluido:')
  console.log(`  ${MAIN_ADMIN.email} (ADMIN, acesso total)`)
  console.log('Os produtores criam conta propria via registo (plano Trial).')
  console.log(`  id=${admin.id}`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
