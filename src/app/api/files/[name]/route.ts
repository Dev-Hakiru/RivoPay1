import { NextRequest, NextResponse } from "next/server";
import { readFile, stat } from "fs/promises";
import path from "path";
import os from "os";

// Serve ficheiros gravados em runtime quando public/uploads não é escritível
// (serverless Vercel: FS read-only excepto /tmp). Procura primeiro em
// public/uploads (servido estático) e depois em /tmp/rivo-uploads.
// Nome validado: apenas UUID.ext, sem path traversal.

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  avif: "image/avif",
  heic: "image/heic",
  heif: "image/heif",
  pdf: "application/pdf",
  zip: "application/zip",
  bin: "application/octet-stream",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  txt: "text/plain; charset=utf-8",
  mp4: "video/mp4",
  mp3: "audio/mpeg",
};

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ name: string }> }
) {
  const { name } = await ctx.params;
  if (!/^[a-f0-9-]{10,64}\.[a-z0-9]{2,8}$/i.test(name)) {
    return NextResponse.json({ error: "Nome inválido" }, { status: 400 });
  }

  const ext = name.split(".").pop()?.toLowerCase() ?? "bin";
  const mime = MIME_BY_EXT[ext] ?? "application/octet-stream";

  const candidates = [
    path.join(process.cwd(), "public", "uploads", name),
    path.join(os.tmpdir(), "rivo-uploads", name),
  ];

  for (const filePath of candidates) {
    try {
      const info = await stat(filePath);
      if (!info.isFile()) continue;
      const data = await readFile(filePath);
      return new NextResponse(new Uint8Array(data), {
        status: 200,
        headers: {
          "Content-Type": mime,
          "Content-Length": String(info.size),
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      });
    } catch {
      // tenta o próximo candidato
    }
  }

  return NextResponse.json({ error: "Ficheiro não encontrado" }, { status: 404 });
}
