import { NextRequest } from "next/server";
import { db } from "@/lib/auth";
import { err, ok } from "@/lib/api";

// GET público: área de membros — exige encomenda paga associada ao email
export async function GET(req: NextRequest) {
  const productId = req.nextUrl.searchParams.get("productId") || "";
  const email = (req.nextUrl.searchParams.get("email") || "").trim().toLowerCase();

  if (!productId || !email) {
    return err("productId e email são obrigatórios");
  }

  const order = await db.order.findFirst({
    where: {
      productId,
      status: "PAID",
      customer: { email },
    },
    orderBy: { createdAt: "desc" },
  });
  if (!order) return err("Ainda não tens acesso a este produto", 403);

  const product = await db.product.findUnique({
    where: { id: productId },
    include: {
      modules: {
        orderBy: { order: "asc" },
        include: { lessons: { orderBy: { order: "asc" } } },
      },
    },
  });
  if (!product) return err("Produto não encontrado", 404);

  return ok({
    product: {
      name: product.name,
      description: product.description,
      modules: product.modules,
    },
  });
}