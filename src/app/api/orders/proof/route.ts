import { NextRequest } from "next/server";
import { db } from "@/lib/auth";
import { err, fireWebhooks, notify, ok } from "@/lib/api";
import { readJson, str } from "@/lib/body";

// ~10MB em caracteres base64 (data URL): aceita print (imagem) ou PDF, como no checkout KuboPay
const MAX_PROOF_LENGTH = 13_700_000;
const ALLOWED_PREFIXES = ["data:image/", "data:application/pdf"];

export async function POST(req: NextRequest) {
  const body = await readJson(req);
  if (!body) return err("Dados inválidos");

  const orderNumber = str(body.orderNumber);
  const proofImage = str(body.proofImage);
  const paymentDate = str(body.paymentDate);

  if (!orderNumber) return err("orderNumber é obrigatório");
  if (!proofImage) return err("Comprovativo é obrigatório");
  if (!ALLOWED_PREFIXES.some((p) => proofImage.startsWith(p))) {
    return err("Formato inválido: envia um print (imagem) ou um PDF");
  }
  if (proofImage.length > MAX_PROOF_LENGTH) {
    return err("Comprovativo demasiado grande (máx. 10MB)");
  }

  const order = await db.order.findUnique({
    where: { orderNumber },
    include: { product: { select: { id: true, name: true } } },
  });
  if (!order) return err("Encomenda não encontrada", 404);
  if (order.status !== "AWAITING_PAYMENT") {
    return err("Esta encomenda já não aguarda pagamento", 400);
  }

  await db.order.update({
    where: { id: order.id },
    data: {
      proofImage,
      status: "IN_REVIEW",
      ...(paymentDate ? { paymentDate } : {}),
    },
  });

  await notify(
    order.ownerId,
    "Comprovativo enviado",
    `O cliente enviou o comprovativo da encomenda ${order.orderNumber} (${order.product.name}). Verifica e confirma o pagamento.`,
    "ORDER"
  );

  await fireWebhooks(order.ownerId, "order.proof_received", {
    orderNumber: order.orderNumber,
    total: order.total,
    product: order.product.name,
  });

  return ok({ ok: true });
}