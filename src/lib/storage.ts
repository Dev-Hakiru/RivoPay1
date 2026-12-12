import { readFile } from 'fs/promises'
import { randomBytes } from 'crypto'
import path from 'path'
import { db } from '@/lib/db'

// Uploaded files (covers, banners, delivery files, payment proofs) are stored
// in Postgres (Supabase) as bytea so the platform works on ANY host —
// including serverless (Netlify/Vercel) where the filesystem is read-only.
// Product/order records only ever store short `/api/files/<id>` paths, keeping
// every JSON payload small — giant data URLs in the request body were what
// caused the 502 on product save.
//
// Chunked upload protocol buffers <=1 MB chunks in StoredFileChunk rows and
// concatenates them into StoredFile.data on finish. Legacy disk uploads (old
// sandbox builds) remain readable via the disk fallback in readStoredFile().

export const UPLOADS_DIR = path.join(process.cwd(), 'uploads')
const META_EXT = '.meta.json'

export type UploadKind = 'IMAGE' | 'PRODUCT_FILE'

export type FileMeta = {
  id: string
  kind: UploadKind
  fileName: string
  mime: string
  size: number
  ownerId: string
  createdAt: number
}

function safeId(id: string): string {
  return /^[a-f0-9]{32}$/.test(id) ? id : ''
}

function safeExt(fileName: string, mime: string): string {
  const ext = path.extname(fileName).toLowerCase().replace(/[^a-z0-9.]/g, '')
  if (ext && ext.length <= 10) return ext
  if (mime === 'image/jpeg') return '.jpg'
  if (mime === 'image/png') return '.png'
  if (mime === 'image/webp') return '.webp'
  if (mime === 'application/pdf') return '.pdf'
  if (mime === 'application/zip') return '.zip'
  if (mime === 'application/epub+zip') return '.epub'
  return '.bin'
}

export const MAX_PRODUCT_FILE_BYTES = 60 * 1024 * 1024 // ~50 MB client cap with headroom
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024
export const MAX_CHUNK_BYTES = 1 * 1024 * 1024 // each request stays small: safe for any gateway

export function limitsFor(kind: UploadKind) {
  return kind === 'IMAGE' ? MAX_IMAGE_BYTES : MAX_PRODUCT_FILE_BYTES
}

export async function initUpload(opts: {
  ownerId: string
  kind: UploadKind
  fileName: string
  mime: string
  size: number
}): Promise<string> {
  const id = randomBytes(16).toString('hex')
  await db.storedFile.create({
    data: {
      id,
      kind: opts.kind,
      fileName: opts.fileName.replace(/[\r\n]/g, '').slice(0, 200),
      mime: opts.mime.slice(0, 120),
      size: 0,
      ownerId: opts.ownerId,
      storageName: id, // provisional; renamed to <id><ext> on finish
      status: 'PENDING',
    },
  })
  // Housekeeping: drop abandoned pending uploads (>24h) so chunks never pile
  // up in the database. Fire-and-forget; never blocks the init response.
  void db.storedFile
    .deleteMany({
      where: { status: 'PENDING', createdAt: { lt: new Date(Date.now() - 24 * 3600 * 1000) } },
    })
    .catch(() => {})
  return id
}

export async function appendChunk(uploadId: string, base64: string, ownerId?: string): Promise<number> {
  const id = safeId(uploadId)
  if (!id) throw new Error('upload_invalido')
  const buf = Buffer.from(base64, 'base64')
  if (buf.length === 0 || buf.length > MAX_CHUNK_BYTES * 2) throw new Error('chunk_invalido')

  // 🔒 SEGURANÇA [VULN-IDOR-UP]: quando ownerId vem da sessão, o chunk só é
  // aceite se o upload pertence ao próprio utilizador (CWE-639, Lei 6).
  const file = await db.storedFile.findFirst({
    where: ownerId ? { id, ownerId } : { id },
  })
  if (!file || file.status !== 'PENDING') throw new Error('upload_invalido')

  const before = await db.storedFileChunk.aggregate({ where: { fileId: id }, _sum: { size: true } })
  const received = before._sum.size ?? 0
  if (received + buf.length > limitsFor(file.kind as UploadKind)) throw new Error('ficheiro_demasiado_grande')

  // seq = max+1; the unique [fileId, seq] constraint guards concurrent chunks.
  let lastError: unknown = null
  for (let attempt = 0; attempt < 3; attempt++) {
    const maxAgg = await db.storedFileChunk.aggregate({ where: { fileId: id }, _max: { seq: true } })
    const seq = (maxAgg._max.seq ?? -1) + 1
    try {
      await db.storedFileChunk.create({ data: { fileId: id, seq, size: buf.length, data: buf } })
      lastError = null
      break
    } catch (err) {
      lastError = err
    }
  }
  if (lastError) throw lastError

  const after = await db.storedFileChunk.aggregate({ where: { fileId: id }, _sum: { size: true } })
  return after._sum.size ?? received + buf.length
}

export async function finishUpload(uploadId: string, ownerId?: string): Promise<{ url: string; meta: FileMeta }> {
  const id = safeId(uploadId)
  if (!id) throw new Error('upload_invalido')
  // 🔒 SEGURANÇA [VULN-IDOR-UP]: finalizar upload de outro utilizador é
  // proibido — filtro por dono da sessão (Lei 6).
  const file = await db.storedFile.findFirst({
    where: ownerId ? { id, ownerId } : { id },
  })
  if (!file || file.status !== 'PENDING') throw new Error('upload_invalido')

  const chunks = await db.storedFileChunk.findMany({ where: { fileId: id }, orderBy: { seq: 'asc' } })
  const bytes = Buffer.concat(chunks.map((c) => c.data))
  if (bytes.length === 0) throw new Error('ficheiro_vazio')
  if (bytes.length > limitsFor(file.kind as UploadKind)) throw new Error('ficheiro_demasiado_grande')

  const finalName = id + safeExt(file.fileName, file.mime)
  await db.storedFile.update({
    where: { id },
    data: { storageName: finalName, data: bytes, size: bytes.length, status: 'READY' },
  })
  await db.storedFileChunk.deleteMany({ where: { fileId: id } })

  const meta: FileMeta = {
    id,
    kind: file.kind as UploadKind,
    fileName: file.fileName,
    mime: file.mime,
    size: bytes.length,
    ownerId: file.ownerId,
    createdAt: file.createdAt.getTime(),
  }
  return { url: `/api/files/${finalName}`, meta }
}

export async function abortUpload(uploadId: string, ownerId?: string): Promise<void> {
  const id = safeId(uploadId)
  if (!id) return
  // Cascade removes any buffered chunks.
  await db.storedFile
    .deleteMany({ where: ownerId ? { id, ownerId, status: 'PENDING' } : { id, status: 'PENDING' } })
    .catch(() => {})
}

export async function readStoredFile(name: string): Promise<{ meta: FileMeta; bytes: Buffer } | null> {
  if (!/^[a-f0-9]{32}\.[a-z0-9.]{1,10}$/.test(name)) return null

  // 1) Postgres — every upload since the serverless migration.
  try {
    const file = await db.storedFile.findFirst({ where: { storageName: name, status: 'READY' } })
    if (file?.data) {
      return {
        meta: {
          id: file.id,
          kind: file.kind as UploadKind,
          fileName: file.fileName,
          mime: file.mime,
          size: file.size,
          ownerId: file.ownerId,
          createdAt: file.createdAt.getTime(),
        },
        bytes: Buffer.from(file.data),
      }
    }
  } catch {
    // DB unavailable — fall through to the legacy disk read.
  }

  // 2) Disk fallback — uploads created before the Postgres migration.
  const filePath = path.join(UPLOADS_DIR, name)
  try {
    const meta = JSON.parse(await readFile(filePath + META_EXT, 'utf8')) as FileMeta
    const bytes = await readFile(filePath)
    return { meta, bytes }
  } catch {
    return null
  }
}
