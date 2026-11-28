import { NextRequest } from "next/server";

export type JsonBody = Record<string, unknown>;

/** Lê o body JSON do request de forma tolerante (devolve null se inválido). */
export async function readJson(req: NextRequest): Promise<JsonBody | null> {
  try {
    const data = (await req.json()) as unknown;
    if (data && typeof data === "object" && !Array.isArray(data)) {
      return data as JsonBody;
    }
    return null;
  } catch {
    return null;
  }
}

/** String segura a partir de unknown (trim incluído). */
export function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

/** Número seguro a partir de unknown. */
export function num(value: unknown, fallback = 0): number {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : NaN;
  return Number.isFinite(n) ? n : fallback;
}

/** String opcional: null se vazio/ausente (para campos nullable). */
export function optStr(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const t = value.trim();
  return t === "" ? null : t;
}

/** Booleano seguro com fallback. */
export function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}
