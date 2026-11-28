import { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { err, ok } from "@/lib/api";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import os from "os";
import { randomUUID } from "crypto";

// Upload de imagens (capa, logo, fundo) e ficheiros de produto (PDF, zip, etc.)
// Em produção serverless (Vercel) o FS é read-only excepto /tmp: tenta primeiro
// public/uploads (servido estaticamente no sandbox/local) e, se falhar, grava
// em /tmp e devolve um URL servido por /api/files/[name].
const MAX_BYTES = 10 * 1024 * 1024; // 10MB

const IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/svg+xml",
  "image/avif",
  // iPhone grava por omissão em HEIC/HEIF: aceitar, mesmo que alguns
  // navegadores não consigam renderizar (a compressão do cliente não decodifica).
  "image/heic",
  "image/heif",
]);

const FILE_TYPES = new Set([
  ...IMAGE_TYPES,
  "application/pdf",
  "application/zip",
  "application/x-zip-compressed",
  "application/octet-stream",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "video/mp4",
  "audio/mpeg",
]);

const EXT_BY_TYPE: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/svg+xml": "svg",
  "image/avif": "avif",
  "image/heic": "heic",
  "image/heif": "heif",
  "application/pdf": "pdf",
  "application/zip": "zip",
  "application/x-zip-compressed": "zip",
  "application/octet-stream": "bin",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "text/plain": "txt",
  "video/mp4": "mp4",
  "audio/mpeg": "mp3",
};

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("error" in auth) return auth.error;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return err("Pedido de upload inválido");
  }

  const file = form.get("file");
  const kind = str(form.get("kind")) || "image";
  if (!(file instanceof File)) return err("Nenhum ficheiro enviado");
  if (file.size <= 0) return err("Ficheiro vazio");
  if (file.size > MAX_BYTES) return err("Ficheiro demasiado grande (máx. 10MB)");

  const isImage = kind !== "file";
  const allowed = isImage ? IMAGE_TYPES : FILE_TYPES;
  const mime = file.type || "application/octet-stream";
  if (!allowed.has(mime)) {
    return err(
      isImage
        ? "Formato de imagem inválido (usa PNG, JPG, WEBP, GIF ou SVG)"
        : "Formato de ficheiro não suportado"
    );
  }

  const ext = EXT_BY_TYPE[mime] ?? "bin";
  const name = `${randomUUID()}.${ext}`;
  const bytes = Buffer.from(await file.arrayBuffer());

  // 1) public/uploads — servido estaticamente (sandbox e ambientes com FS
  //    persistente). 2) /tmp/rivo-uploads — serverless (Vercel), servido
  //    dinamicamente por /api/files/[name].
  const publicDir = path.join(process.cwd(), "public", "uploads");
  try {
    await mkdir(publicDir, { recursive: true });
    await writeFile(path.join(publicDir, name), bytes);
    return ok({
      url: `/uploads/${name}`,
      size: file.size,
      type: mime,
      name: file.name,
    });
  } catch {
    try {
      const tmpDir = path.join(os.tmpdir(), "rivo-uploads");
      await mkdir(tmpDir, { recursive: true });
      await writeFile(path.join(tmpDir, name), bytes);
      return ok({
        url: `/api/files/${name}`,
        size: file.size,
        type: mime,
        name: file.name,
      });
    } catch {
      return err("Não foi possível guardar o ficheiro", 500);
    }
  }
}

function str(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}
