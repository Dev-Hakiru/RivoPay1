import { NextRequest, NextResponse } from "next/server";
import { SignJWT, jwtVerify } from "jose";
import { db } from "@/lib/db";

const SECRET = new TextEncoder().encode(
  process.env.AUTH_SECRET || "rivo-secret-key-change-in-production-2026"
);

const COOKIE_NAME = "rivo_session";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: string;
  plan: string;
  planExpiresAt?: Date | string | null;
  trialUsed?: boolean;
}

export async function createSessionToken(user: SessionUser): Promise<string> {
  return await new SignJWT({ ...user })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(SECRET);
}

export async function getSessionFromRequest(
  req: NextRequest
): Promise<SessionUser | null> {
  // Prioridade: cabeçalho Authorization: Bearer (funciona em qualquer contexto,
  // incl. iframes de origem cruzada onde cookies de terceiros são bloqueados);
  // fallback para o cookie de sessão (site real, primeira parte).
  const authHeader = req.headers.get("authorization");
  const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
  const token = bearer || req.cookies.get(COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, SECRET);
    return {
      id: payload.id as string,
      name: payload.name as string,
      email: payload.email as string,
      role: payload.role as string,
      plan: payload.plan as string,
    };
  } catch {
    return null;
  }
}

export { COOKIE_NAME };

// Sobrecargas: setSessionCookie(res, user) grava o cookie na resposta;
// setSessionCookie(user) mantém retrocompatibilidade e devolve a string do cookie.
export async function setSessionCookie(
  res: NextResponse,
  user: SessionUser
): Promise<NextResponse>;
export async function setSessionCookie(user: SessionUser): Promise<string>;
export async function setSessionCookie(
  resOrUser: NextResponse | SessionUser,
  maybeUser?: SessionUser
): Promise<NextResponse | string> {
  const user = (maybeUser ?? resOrUser) as SessionUser;
  const token = await createSessionToken(user);
  if (maybeUser) {
    (resOrUser as NextResponse).cookies.set({
      name: COOKIE_NAME,
      value: token,
      httpOnly: true,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 30,
      path: "/",
    });
    return resOrUser as NextResponse;
  }
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}`;
}

// Anexa um token já criado como cookie de sessão na resposta.
// Usado quando o mesmo token vai também no corpo da resposta (fallback Bearer).
export function attachSessionCookie(res: NextResponse, token: string): NextResponse {
  res.cookies.set({
    name: COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30,
    path: "/",
  });
  return res;
}

// Limpa o cookie de sessão numa resposta (logout).
export function clearSessionCookieOn(res: NextResponse): NextResponse {
  res.cookies.set({
    name: COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    maxAge: 0,
    path: "/",
  });
  return res;
}

export function clearSessionCookie(): string {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export async function requireAuth(
  req: NextRequest
): Promise<{ user: SessionUser } | { error: NextResponse }> {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return {
      error: NextResponse.json(
        { error: "Não autenticado" },
        { status: 401 }
      ),
    };
  }
  // Vai sempre à BD buscar dados frescos: o JWT pode ter plano/role
  // desatualizados e a assinatura pode ter expirado entretanto.
  const dbUser = await db.user.findUnique({
    where: { id: session.id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      plan: true,
      planExpiresAt: true,
      trialUsed: true,
    },
  });
  if (!dbUser) {
    return {
      error: NextResponse.json(
        { error: "Não autenticado" },
        { status: 401 }
      ),
    };
  }
  const { resolvePlanState } = await import("@/lib/api");
  const state = resolvePlanState(dbUser.plan, dbUser.planExpiresAt);
  return {
    user: {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      role: dbUser.role,
      plan: state.plan, // plano efetivo (EXPIRED quando a assinatura passou do prazo)
      planExpiresAt: dbUser.planExpiresAt,
      trialUsed: dbUser.trialUsed,
    },
  };
}

export async function requireAdmin(
  req: NextRequest
): Promise<{ user: SessionUser } | { error: NextResponse }> {
  const result = await requireAuth(req);
  if ("error" in result) return result;
  if (result.user.role !== "ADMIN") {
    return {
      error: NextResponse.json(
        { error: "Acesso restrito ao administrador" },
        { status: 403 }
      ),
    };
  }
  return result;
}

export { db };
