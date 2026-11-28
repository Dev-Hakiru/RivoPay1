// ============ RIVO — Exportar dados locais (SQLite) para JSON ============
// Corre ANTES do cutover: captura todas as linhas da base local para
// db/backup.json, que depois é importado para o Supabase com
// scripts/import-supabase.mjs.
// Uso: bun scripts/export-local-data.mjs
import { PrismaClient } from "@prisma/client";
import { writeFileSync } from "node:fs";

const db = new PrismaClient();

const backup = {
  exportedAt: new Date().toISOString(),
  users: await db.user.findMany(),
  products: await db.product.findMany(),
  orderBumps: await db.orderBump.findMany(),
  customers: await db.customer.findMany(),
  orders: await db.order.findMany(),
  paymentMethods: await db.paymentMethod.findMany(),
  webhooks: await db.webhook.findMany(),
  webhookLogs: await db.webhookLog.findMany(),
  notifications: await db.notification.findMany(),
  courseModules: await db.courseModule.findMany(),
  lessons: await db.lesson.findMany(),
  auditLogs: await db.auditLog.findMany(),
  trackingEvents: await db.trackingEvent.findMany(),
};

writeFileSync(
  new URL("../db/backup.json", import.meta.url),
  JSON.stringify(backup, null, 2)
);

const counts = Object.entries(backup)
  .filter(([k]) => k !== "exportedAt")
  .map(([k, v]) => `${k}: ${v.length}`)
  .join(", ");
console.log(`Backup concluído → db/backup.json (${counts})`);

await db.$disconnect();
