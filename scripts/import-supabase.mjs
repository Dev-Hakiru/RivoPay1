// ============ RIVO — Importar backup JSON para o Supabase (PostgreSQL) ============
// Corre DEPOIS do cutover (schema postgresql + client regenerado):
// carrega db/backup.json para a nova base, respeitando a ordem das FKs.
// Idempotente por tabela (deleteMany antes de createMany) — pode repetir
// sem duplicar dados, desde que os IDs se mantenham (são cuids estáveis).
// Uso: bun scripts/import-supabase.mjs
import { PrismaClient } from "@prisma/client";
import { readFileSync } from "node:fs";

const db = new PrismaClient();
const backup = JSON.parse(
  readFileSync(new URL("../db/backup.json", import.meta.url), "utf-8")
);

// Ordem dependency-safe. APAGAR: primeiro os filhos com FK RESTRICT
// (Order → Product/Customer/User são RESTRICT, por isso as encomendas
// saem antes de tudo). CRIAR: users → products → modules/lessons/bumps →
// customers → orders → métodos/webhooks/logs/notifications/audit/tracking.
await db.order.deleteMany();
await db.webhookLog.deleteMany();
await db.webhook.deleteMany();
await db.notification.deleteMany();
await db.auditLog.deleteMany();
await db.trackingEvent.deleteMany();
await db.lesson.deleteMany();
await db.courseModule.deleteMany();
await db.orderBump.deleteMany();
await db.paymentMethod.deleteMany();
await db.customer.deleteMany();
await db.product.deleteMany();
await db.user.deleteMany();

await db.user.createMany({ data: backup.users });
await db.product.createMany({ data: backup.products });
await db.courseModule.createMany({ data: backup.courseModules });
await db.lesson.createMany({ data: backup.lessons });
await db.orderBump.createMany({ data: backup.orderBumps });
await db.customer.createMany({ data: backup.customers });
await db.order.createMany({ data: backup.orders });
await db.paymentMethod.createMany({ data: backup.paymentMethods });
await db.webhook.createMany({ data: backup.webhooks });
await db.webhookLog.createMany({ data: backup.webhookLogs });
await db.notification.createMany({ data: backup.notifications });
await db.auditLog.createMany({ data: backup.auditLogs });
await db.trackingEvent.createMany({ data: backup.trackingEvents });

const counts = [
  "users",
  "products",
  "orderBumps",
  "customers",
  "orders",
  "paymentMethods",
  "webhooks",
  "webhookLogs",
  "notifications",
  "courseModules",
  "lessons",
  "auditLogs",
  "trackingEvents",
]
  .map((k) => `${k}: ${backup[k]?.length ?? 0}`)
  .join(", ");
console.log(`Importação concluída para o Supabase (${counts})`);

await db.$disconnect();
