"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

// ============ RIVO — Roteador de views (SPA na rota /) ============
// Views: landing | auth | checkout | success | members | producer | admin

export interface ViewParams {
  view: string;
  slug?: string;
  order?: string;
  productId?: string;
  tab?: string;
  id?: string;
  plan?: string; // plano pré-selecionado vindo da landing (Preços)
}

export function parseParams(search?: string): ViewParams {
  const s = search ?? (typeof window === "undefined" ? "" : window.location.search);
  const p = new URLSearchParams(s);
  return {
    view: p.get("view") || "landing",
    slug: p.get("slug") || undefined,
    order: p.get("order") || undefined,
    productId: p.get("productId") || undefined,
    tab: p.get("tab") || undefined,
    id: p.get("id") || undefined,
    plan: p.get("plan") || undefined,
  };
}

// Pilha de navegação interna (o histórico do browser também funciona,
// mas «Voltar» usa esta pilha para nunca sair da aplicação).
const navStack: string[] = [];

export function navigate(params: ViewParams) {
  // Guarda a URL atual na pilha interna para suportar o botão «Voltar».
  if (typeof window !== "undefined") {
    navStack.push(window.location.pathname + window.location.search);
  }
  const sp = new URLSearchParams();
  if (params.view && params.view !== "landing") sp.set("view", params.view);
  if (params.slug) sp.set("slug", params.slug);
  if (params.order) sp.set("order", params.order);
  if (params.productId) sp.set("productId", params.productId);
  if (params.tab) sp.set("tab", params.tab);
  if (params.id) sp.set("id", params.id);
  if (params.plan) sp.set("plan", params.plan);
  const qs = sp.toString();
  const url = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
  window.history.pushState({}, "", url);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo({ top: 0 });
}

// Volta à vista anterior dentro da RIVO. Se não houver histórico interno
// (ex.: o cliente abriu um link de checkout direto), usa o fallback.
export function goBack(fallback: ViewParams) {
  const current = window.location.pathname + window.location.search;
  // Limpa entradas obsoletas (ex.: depois de usar o botão voltar do browser)
  while (navStack.length > 0 && navStack[navStack.length - 1] === current) {
    navStack.pop();
  }
  const prev = navStack.pop();
  if (prev) {
    navigate(parseParams(prev.includes("?") ? prev.slice(prev.indexOf("?")) : ""));
  } else {
    navigate(fallback);
  }
}

// Cache leve de sessão (partilhado entre abas via localStorage): permite que páginas
// públicas decidam se «Voltar» regressa ao painel do produtor ou à página inicial.
// É limpo no logout e no falhar de /api/auth/me, por isso nunca fica obsoleto.
export function setAuthedCache(value: boolean) {
  try {
    if (value) {
      window.localStorage.setItem("rivo:authed", "1");
    } else {
      window.localStorage.removeItem("rivo:authed");
    }
  } catch {
    // localStorage indisponível
  }
}

// ============ Token de sessão (fallback Bearer) ============
// Em contextos onde o navegador bloqueia cookies de terceiros (ex.: preview em
// iframe de origem cruzada), o cookie de sessão nunca é gravado. O token JWT
// devolvido por /api/auth/login e /api/auth/register é guardado aqui e enviado
// via cabeçalho Authorization: Bearer — funciona em qualquer contexto.
const TOKEN_KEY = "rivo:token";

export function setStoredToken(token?: string | null) {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // localStorage indisponível
  }
}

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function isAuthedCached(): boolean {
  try {
    return window.localStorage.getItem("rivo:authed") === "1";
  } catch {
    return false;
  }
}

// «Voltar» inteligente: histórico interno → painel (se autenticado) → página inicial.
export function goBackSmart() {
  goBack(isAuthedCached() ? { view: "producer" } : { view: "landing" });
}

export function useViewParams(): ViewParams {
  // useSyncExternalStore evita hydration mismatch: SSR usa "", o cliente
  // re-renderiza imediatamente com a URL real sem divergir do HTML do servidor.
  const search = useSyncExternalStore(
    (cb) => {
      window.addEventListener("popstate", cb);
      return () => window.removeEventListener("popstate", cb);
    },
    () => window.location.search,
    () => ""
  );
  return useMemo(() => parseParams(search), [search]);
}

// ============ Cliente HTTP ============
export async function api<T = unknown>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const token = getStoredToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(path, {
    ...options,
    headers: { ...headers, ...(options?.headers as Record<string, string> | undefined) },
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; token?: unknown };
  if (!res.ok) {
    // Sessão inválida/expirada: limpa o token local para não repetir 401.
    if (res.status === 401 && path.startsWith("/api/auth/")) {
      setStoredToken(null);
    }
    throw new Error(data.error || "Erro na requisição");
  }
  // Login/registo devolvem o token JWT: guarda para o fallback Bearer.
  if (
    res.ok &&
    path.startsWith("/api/auth/") &&
    typeof data.token === "string" &&
    data.token
  ) {
    setStoredToken(data.token);
  }
  // Logout: limpa o token local.
  if (res.ok && path === "/api/auth/logout") {
    setStoredToken(null);
  }
  return data as T;
}

// ============ Compressão de imagens no cliente ============
// Fotos de celular chegam com 4–12MB (ou HEIC no iPhone). Comprimir antes de
// enviar: diminui o tempo de upload, respeita o limite de 10MB do servidor e
// o limite de corpo de 4.5MB dos serverless da Vercel (comprovativo base64).
const COMPRESS_MAX_DIM = 1920;
const COMPRESS_QUALITY = 0.82;

// Converte para JPEG escalado. Devolve null se a imagem não for decodificável
// (ex.: HEIC em navegadores sem suporte) — nesse caso o upload segue original.
export async function compressImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  if (file.type === "image/svg+xml" || file.type === "image/gif") return file;
  // Já é pequena e num formato web: não vale o custo do canvas.
  if (file.size <= 300 * 1024 && /png|jpeg|webp/.test(file.type)) return file;

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(
      1,
      COMPRESS_MAX_DIM / Math.max(bitmap.width, bitmap.height)
    );
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(
        (b) => resolve(b),
        "image/jpeg",
        COMPRESS_QUALITY
      )
    );
    if (!blob || blob.size >= file.size) return file; // compressão não compensou
    const base = file.name.replace(/\.[^.]+$/, "") || "imagem";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
  } catch {
    // HEIC ou decodificação falhou: segue o ficheiro original.
    return file;
  }
}

// Upload de imagens e ficheiros para /api/upload (multipart)
export async function uploadFile(
  file: File,
  kind: "image" | "file" = "image"
): Promise<string> {
  const prepared = kind === "image" ? await compressImage(file) : file;
  const fd = new FormData();
  fd.append("file", prepared);
  fd.append("kind", kind);
  const token = getStoredToken();
  const res = await fetch("/api/upload", {
    method: "POST",
    body: fd,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !data.url) {
    throw new Error(data.error || "Erro no upload");
  }
  return data.url;
}

export { PAYMENT_METHOD_LABEL, paymentLabel } from "@/lib/payment-catalog";

export function formatKz(value: number): string {
  return new Intl.NumberFormat("pt-AO", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

export function fmtDate(value?: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("pt-AO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function fmtDateTime(value?: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleString("pt-AO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const ORDER_STATUS_LABEL: Record<string, string> = {
  AWAITING_PAYMENT: "Aguarda pagamento",
  IN_REVIEW: "Em análise",
  PAID: "Pago",
  REJECTED: "Rejeitado",
};

export const PRODUCT_TYPE_LABEL: Record<string, string> = {
  EBOOK: "Ebook",
  COURSE: "Curso",
  MENTORIA: "Mentoria",
  SOFTWARE: "Software",
  OUTRO: "Outro",
};
