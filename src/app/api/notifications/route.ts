import { NextRequest } from "next/server";
import { db, requireAuth } from "@/lib/auth";
import { err, ok } from "@/lib/api";
import { readJson, str } from "@/lib/body";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;

  const notifications = await db.notification.findMany({
    where: { userId: auth.user.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return ok({ notifications });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;

  const body = await readJson(req);
  const id = body ? str(body.id) : "";

  if (id) {
    const notification = await db.notification.findFirst({
      where: { id, userId: user.id },
    });
    if (!notification) return err("Notificação não encontrada", 404);
    await db.notification.update({ where: { id }, data: { read: true } });
  } else {
    await db.notification.updateMany({
      where: { userId: user.id, read: false },
      data: { read: true },
    });
  }

  return ok({ ok: true });
}