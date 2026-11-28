import { NextRequest } from "next/server";
import { db, requireAuth } from "@/lib/auth";
import { err, ok } from "@/lib/api";
import { readJson, str } from "@/lib/body";

// POST público: regista evento de tracking
export async function POST(req: NextRequest) {
  const body = await readJson(req);
  if (!body) return err("Dados inválidos");

  const productId = str(body.productId);
  const event = str(body.event);
  if (!productId) return err("productId é obrigatório");
  if (!event) return err("event é obrigatório");

  const product = await db.product.findUnique({
    where: { id: productId },
    select: { id: true },
  });
  if (!product) return err("Produto não encontrado", 404);

  await db.trackingEvent.create({
    data: {
      productId,
      event,
      orderId: str(body.orderId) || null,
      utmSource: str(body.utmSource) || null,
      utmMedium: str(body.utmMedium) || null,
    },
  });

  return ok({ ok: true });
}

// GET (auth): eventos de um produto do utilizador
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;

  const productId = req.nextUrl.searchParams.get("productId") || "";
  if (!productId) return err("productId é obrigatório");

  const product = await db.product.findUnique({
    where: { id: productId },
    select: { id: true, ownerId: true },
  });
  if (!product || product.ownerId !== auth.user.id) {
    return err("Produto não encontrado ou sem permissão", 404);
  }

  const events = await db.trackingEvent.findMany({
    where: { productId },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return ok({ events });
}