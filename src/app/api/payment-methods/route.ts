import { NextRequest } from "next/server";
import { db, requireAuth } from "@/lib/auth";
import { err, ok } from "@/lib/api";
import { readJson, str } from "@/lib/body";
import { PAYMENT_METHOD_TYPES } from "@/lib/payment-catalog";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;

  const methods = await db.paymentMethod.findMany({
    where: { userId: auth.user.id },
    orderBy: { createdAt: "asc" },
  });

  return ok({ methods });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;

  const body = await readJson(req);
  if (!body) return err("Dados inválidos");

  const type = str(body.type).toUpperCase();
  const accountName = str(body.accountName);
  const accountNumber = str(body.accountNumber);

  if (!PAYMENT_METHOD_TYPES.includes(type)) {
    return err("Tipo de método inválido");
  }
  // O produtor apenas indica a sua referência; o titular usa o nome da conta RIVO.
  if (!accountNumber) {
    return err("A referência de pagamento é obrigatória");
  }

  const method = await db.paymentMethod.create({
    data: {
      userId: user.id,
      type,
      accountName: accountName || user.name,
      accountNumber,
      instructions: str(body.instructions) || null,
      active: true,
    },
  });

  return ok({ method }, { status: 201 });
}

export async function PUT(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;

  const id = req.nextUrl.searchParams.get("id") || "";
  if (!id) return err("id é obrigatório");

  const method = await db.paymentMethod.findUnique({ where: { id } });
  if (!method || method.userId !== user.id) {
    return err("Método de pagamento não encontrado ou sem permissão", 404);
  }

  const body = await readJson(req);
  if (!body) return err("Dados inválidos");

  const type = "type" in body ? str(body.type).toUpperCase() : undefined;
  if (type !== undefined && !PAYMENT_METHOD_TYPES.includes(type)) {
    return err("Tipo de método inválido");
  }

  const updated = await db.paymentMethod.update({
    where: { id },
    data: {
      ...(type ? { type } : {}),
      ...("accountName" in body && str(body.accountName)
        ? { accountName: str(body.accountName) }
        : {}),
      ...("accountNumber" in body && str(body.accountNumber)
        ? { accountNumber: str(body.accountNumber) }
        : {}),
      ...("instructions" in body ? { instructions: str(body.instructions) || null } : {}),
      ...("active" in body && typeof body.active === "boolean"
        ? { active: body.active }
        : {}),
    },
  });

  return ok({ method: updated });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;

  const id = req.nextUrl.searchParams.get("id") || "";
  if (!id) return err("id é obrigatório");

  const method = await db.paymentMethod.findUnique({ where: { id } });
  if (!method || method.userId !== user.id) {
    return err("Método de pagamento não encontrado ou sem permissão", 404);
  }

  await db.paymentMethod.delete({ where: { id } });

  return ok({ ok: true });
}