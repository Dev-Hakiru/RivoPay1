import { clearSessionCookieOn } from "@/lib/auth";
import { ok } from "@/lib/api";

export async function POST() {
  return clearSessionCookieOn(ok({ ok: true }));
}