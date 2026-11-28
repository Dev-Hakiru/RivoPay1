import { NextRequest } from "next/server";
import { db, requireAuth } from "@/lib/auth";
import { err, ok, PLAN_LIMITS, featureGuard } from "@/lib/api";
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

function slugify(text: string): string {
  const base = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return base || "produto";
}

// Valida e serializa a configuração de personalização do checkout (JSON)
function parseCheckoutConfig(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return undefined;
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

async function uniqueSlug(name: string): Promise<string> {
  const base = slugify(name);
  const exists = await db.product.findUnique({
    where: { slug: base },
    select: { id: true },
  });
  if (!exists) return base;
  return `${base}-${crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`;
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

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;

  const products = await db.product.findMany({
    where: { ownerId: auth.user.id },
    include: {
      bumps: { orderBy: { createdAt: "asc" } },
      modules: {
        orderBy: { order: "asc" },
        include: { lessons: { orderBy: { order: "asc" } } },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return ok({ products });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;
  const { user } = auth;

  const body = await readJson(req);
  if (!body) return err("Dados inválidos");

  const name = str(body.name);
  const description = str(body.description);
  const price = num(body.price, NaN);
  if (!name || !description) return err("Nome e descrição são obrigatórios");
  if (!Number.isFinite(price) || price < 0) return err("Preço inválido");

  // Plano expirado: bloqueia a criação até renovar
  if (user.plan === "EXPIRED") {
    return err(
      "A tua assinatura expirou. Renova ou escolhe um novo plano na aba Assinatura para continuar a criar produtos.",
      403
    );
  }

  // Limite de produtos por plano
  const count = await db.product.count({ where: { ownerId: user.id } });
  const plan = PLAN_LIMITS[user.plan] ?? PLAN_LIMITS.TRIAL;
  if (count >= plan.products) {
    return err(
      `O teu plano ${plan.label} permite ${plan.products} produtos. Faz upgrade para adicionar mais.`,
      403
    );
  }

  // Funcionalidades exclusivas por plano
  const pixelIdInput = optStr(body.pixelId);
  if (pixelIdInput) {
    const guard = featureGuard(user.plan, "pixel");
    if (guard) return guard;
  }
  if (bool(body.utmifyEnabled, false)) {
    const guard = featureGuard(user.plan, "utmify");
    if (guard) return guard;
  }
  if ((str(body.accessType, "DOWNLOAD") || "DOWNLOAD") === "MEMBERS") {
    const guard = featureGuard(user.plan, "members");
    if (guard) return guard;
  }

  const slug = await uniqueSlug(name);
  const modules = parseModules(body.modules);

  const product = await db.product.create({
    data: {
      ownerId: user.id,
      name,
      description,
      type: str(body.type, "EBOOK") || "EBOOK",
      price,
      slug,
      image: optStr(body.image),
      fileUrl: optStr(body.fileUrl),
      deliveryNote: optStr(body.deliveryNote),
      headline: optStr(body.headline),
      checkoutColor: str(body.checkoutColor, "#10B981") || "#10B981",
      accessType: str(body.accessType, "DOWNLOAD") || "DOWNLOAD",
      ...(parseCheckoutConfig(body.checkoutConfig) !== undefined
        ? { checkoutConfig: parseCheckoutConfig(body.checkoutConfig) }
        : {}),
      pixelId: pixelIdInput,
      utmifyEnabled: bool(body.utmifyEnabled, false),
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
    include: {
      bumps: true,
      modules: {
        orderBy: { order: "asc" },
        include: { lessons: { orderBy: { order: "asc" } } },
      },
    },
  });

  await db.auditLog.create({
    data: {
      actorId: user.id,
      action: "product.create",
      target: product.id,
      meta: JSON.stringify({ name: product.name, price: product.price, type: product.type }),
    },
  });

  return ok({ product }, { status: 201 });
}