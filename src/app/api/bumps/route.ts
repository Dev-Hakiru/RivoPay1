import { NextRequest } from "next/server";
import { db, requireAuth } from "@/lib/auth";
import { err, ok, featureGuard } from "@/lib/api";
import { num, readJson, str } from "@/lib/body";

async function assertOwnedProduct(productId: string, userId: string) {
  return db.product.findFirst({
    where: { id: productId, ownerId: userId },
    select: { id: true },
  });
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;

  const productId = req.nextUrl.searchParams.get("productId") || "";
  if (!productId) return err("productId é obrigatório");

  const product = await assertOwnedProduct(productId, auth.user.id);
  if (!product) return err("Produto não encontrado ou sem permissão", 404);

  const bumps = await db.orderBump.findMany({
    where: { productId },
    orderBy: { createdAt: "asc" },
  });

  return ok({ bumps });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;

  // Order bumps são exclusivos do plano Starter+
  const guard = featureGuard(user.plan, "bumps");
  if (guard) return guard;

  const body = await readJson(req);
  if (!body) return err("Dados inválidos");

  const productId = str(body.productId);
  const kind = str(body.kind) || "BUMP";
  const title = str(body.title);
  const description = str(body.description);
  const price = num(body.price, NaN);

  if (!productId) return err("productId é obrigatório");
  if (!title) return err("Título é obrigatório");
  if (!Number.isFinite(price) || price < 0) return err("Preço inválido");
  if (!["BUMP", "UPSELL", "DOWNSELL"].includes(kind)) {
    return err("Tipo de oferta inválido");
  }

  const product = await assertOwnedProduct(productId, user.id);
  if (!product) return err("Produto não encontrado ou sem permissão", 404);

  const bump = await db.orderBump.create({
    data: { productId, kind, title, description, price, active: true },
  });

  return ok({ bump }, { status: 201 });
}

export async function PUT(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;

  const id = req.nextUrl.searchParams.get("id") || "";
  if (!id) return err("id é obrigatório");

  const bump = await db.orderBump.findUnique({
    where: { id },
    include: { product: { select: { ownerId: true } } },
  });
  if (!bump || bump.product.ownerId !== user.id) {
    return err("Order bump não encontrado ou sem permissão", 404);
  }

  const body = await readJson(req);
  if (!body) return err("Dados inválidos");

  let price: number | undefined;
  if ("price" in body) {
    price = num(body.price, NaN);
    if (!Number.isFinite(price) || price < 0) return err("Preço inválido");
  }

  const updated = await db.orderBump.update({
    where: { id },
    data: {
      ...("title" in body && str(body.title) ? { title: str(body.title) } : {}),
      ...("description" in body ? { description: str(body.description) } : {}),
      ...("kind" in body && ["BUMP", "UPSELL", "DOWNSELL"].includes(str(body.kind))
        ? { kind: str(body.kind) }
        : {}),
      ...(price !== undefined ? { price } : {}),
      ...("active" in body && typeof body.active === "boolean"
        ? { active: body.active }
        : {}),
    },
  });

  return ok({ bump: updated });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;

  const id = req.nextUrl.searchParams.get("id") || "";
  if (!id) return err("id é obrigatório");

  const bump = await db.orderBump.findUnique({
    where: { id },
    include: { product: { select: { ownerId: true } } },
  });
  if (!bump || bump.product.ownerId !== user.id) {
    return err("Order bump não encontrado ou sem permissão", 404);
  }

  await db.orderBump.delete({ where: { id } });

  return ok({ ok: true });
}