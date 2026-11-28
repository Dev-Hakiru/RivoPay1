import { NextRequest } from "next/server";
import { db, requireAuth } from "@/lib/auth";
import { err, ok, featureGuard } from "@/lib/api";
import { bool, num, optStr, readJson, str } from "@/lib/body";

interface LessonInput {
  title?: unknown;
  content?: unknown;
  type?: unknown;
}

interface ModuleInput {
  title?: unknown;
  lessons?: unknown;
}

const PRODUCT_INCLUDE = {
  bumps: { orderBy: { createdAt: "asc" as const } },
  modules: {
    orderBy: { order: "asc" as const },
    include: { lessons: { orderBy: { order: "asc" as const } } },
  },
};

// Valida e serializa a configuração de personalização do checkout (JSON)
function parseCheckoutConfig(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") return undefined;
  const t = value.trim();
  if (t === "") return null;
  try {
    JSON.parse(t);
    return t;
  } catch {
    return undefined;
  }
}

function parseModules(
  value: unknown
): Array<{ title: string; lessons: Array<{ title: string; content: string; type: string }> }> | null {
  if (!Array.isArray(value)) return null;
  return value.map((m) => {
    const mod = (m ?? {}) as ModuleInput;
    const lessons = Array.isArray(mod.lessons)
      ? mod.lessons.map((l, li) => {
          const lesson = (l ?? {}) as LessonInput;
          return {
            title: str(lesson.title, `Aula ${li + 1}`) || `Aula ${li + 1}`,
            content: str(lesson.content),
            type: str(lesson.type, "VIDEO") || "VIDEO",
          };
        })
      : [];
    return { title: str(mod.title, "Módulo") || "Módulo", lessons };
  });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { id } = await params;

  const product = await db.product.findUnique({
    where: { id },
    include: PRODUCT_INCLUDE,
  });
  if (!product) return err("Produto não encontrado", 404);
  if (product.ownerId !== auth.user.id && auth.user.role !== "ADMIN") {
    return err("Sem permissão", 403);
  }

  return ok({ product });
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;
  const { id } = await params;

  const product = await db.product.findUnique({ where: { id } });
  if (!product) return err("Produto não encontrado", 404);
  if (product.ownerId !== user.id) return err("Sem permissão", 403);

  const body = await readJson(req);
  if (!body) return err("Dados inválidos");

  // Validações
  let price: number | undefined;
  if ("price" in body) {
    price = num(body.price, NaN);
    if (!Number.isFinite(price) || price < 0) return err("Preço inválido");
  }

  const name = "name" in body ? str(body.name) : undefined;
  if (name !== undefined && !name) return err("Nome não pode ficar vazio");

  const description = "description" in body ? str(body.description) : undefined;
  if (description !== undefined && !description) {
    return err("Descrição não pode ficar vazia");
  }

  const status = "status" in body ? str(body.status) : undefined;
  if (status !== undefined && status !== "ACTIVE" && status !== "PAUSED") {
    return err("Estado inválido (ACTIVE ou PAUSED)");
  }

  const modules = parseModules(body.modules);

  // Funcionalidades exclusivas por plano (também na edição)
  if ("pixelId" in body && optStr(body.pixelId)) {
    const guard = featureGuard(user.plan, "pixel");
    if (guard) return guard;
  }
  if ("utmifyEnabled" in body && bool(body.utmifyEnabled, false)) {
    const guard = featureGuard(user.plan, "utmify");
    if (guard) return guard;
  }
  if (
    "accessType" in body &&
    str(body.accessType) === "MEMBERS" &&
    product.accessType !== "MEMBERS"
  ) {
    const guard = featureGuard(user.plan, "members");
    if (guard) return guard;
  }

  // Se vierem módulos, apaga os existentes e recria (lessons em cascade)
  if (modules) {
    await db.courseModule.deleteMany({ where: { productId: product.id } });
  }

  const updated = await db.product.update({
    where: { id: product.id },
    data: {
      ...(name !== undefined ? { name } : {}),
      ...(description !== undefined ? { description } : {}),
      ...("type" in body && str(body.type) ? { type: str(body.type) } : {}),
      ...(price !== undefined ? { price } : {}),
      ...("headline" in body ? { headline: optStr(body.headline) } : {}),
      ...("image" in body ? { image: optStr(body.image) } : {}),
      ...("fileUrl" in body ? { fileUrl: optStr(body.fileUrl) } : {}),
      ...("deliveryNote" in body ? { deliveryNote: optStr(body.deliveryNote) } : {}),
      ...("checkoutColor" in body && str(body.checkoutColor)
        ? { checkoutColor: str(body.checkoutColor) }
        : {}),
      ...("accessType" in body && str(body.accessType)
        ? { accessType: str(body.accessType) }
        : {}),
      ...(parseCheckoutConfig(body.checkoutConfig) !== undefined
        ? { checkoutConfig: parseCheckoutConfig(body.checkoutConfig) }
        : {}),
      ...("pixelId" in body ? { pixelId: optStr(body.pixelId) } : {}),
      ...("utmifyEnabled" in body
        ? { utmifyEnabled: bool(body.utmifyEnabled, product.utmifyEnabled) }
        : {}),
      ...(status !== undefined ? { status } : {}),
      ...(modules
        ? {
            modules: {
              create: modules.map((m, mi) => ({
                title: m.title,
                order: mi + 1,
                lessons: {
                  create: m.lessons.map((l, li) => ({
                    title: l.title,
                    content: l.content,
                    type: l.type,
                    order: li + 1,
                  })),
                },
              })),
            },
          }
        : {}),
    },
    include: PRODUCT_INCLUDE,
  });

  await db.auditLog.create({
    data: {
      actorId: user.id,
      action: "product.update",
      target: product.id,
      meta: JSON.stringify({ name: updated.name }),
    },
  });

  return ok({ product: updated });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;
  const { id } = await params;

  const product = await db.product.findUnique({
    where: { id },
    select: { id: true, ownerId: true, name: true },
  });
  if (!product) return err("Produto não encontrado", 404);
  if (product.ownerId !== user.id) return err("Sem permissão", 403);

  // O schema não faz cascade de encomendas/eventos, removemos primeiro
  await db.order.deleteMany({ where: { productId: product.id } });
  await db.trackingEvent.deleteMany({ where: { productId: product.id } });
  await db.product.delete({ where: { id: product.id } }); // bumps e modules em cascade

  await db.auditLog.create({
    data: {
      actorId: user.id,
      action: "product.delete",
      target: product.id,
      meta: JSON.stringify({ name: product.name }),
    },
  });

  return ok({ ok: true });
}