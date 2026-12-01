import { mkdir, appendFile, rename, readFile, writeFile, unlink, stat } from 'fs/promises'
import { randomBytes } from 'crypto'
import path from 'path'

// Uploaded files live on disk (NOT in the DB). The DB only stores short
// `/api/files/<id>` paths. This keeps every JSON payload small — giant data
// URLs in the request body were what caused the 502 on product save.

export const UPLOADS_DIR = path.join(process.cwd(), 'uploads')
const TMP_DIR = path.join(UPLOADS_DIR, 'tmp')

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

async function ensureDirs() {
  await mkdir(TMP_DIR, { recursive: true })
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
  await ensureDirs()
  const id = randomBytes(16).toString('hex')
  const meta: FileMeta = {
    id,
    kind: opts.kind,
    fileName: opts.fileName.replace(/[\r\n]/g, '').slice(0, 200),
    mime: opts.mime.slice(0, 120),
    size: opts.size,
    ownerId: opts.ownerId,
    createdAt: Date.now(),
  }
  await writeFile(path.join(TMP_DIR, id + META_EXT), JSON.stringify(meta), 'utf8')
  await writeFile(path.join(TMP_DIR, id + '.part'), Buffer.alloc(0))
  return id
}

export async function appendChunk(uploadId: string, base64: string): Promise<number> {
  await ensureDirs()
  const id = safeId(uploadId)
  if (!id) throw new Error('upload_invalido')
  const metaPath = path.join(TMP_DIR, id + META_EXT)
  const partPath = path.join(TMP_DIR, id + '.part')
  let meta: FileMeta
  try {
    meta = JSON.parse(await readFile(metaPath, 'utf8')) as FileMeta
  } catch {
    throw new Error('upload_invalido')
  }

  const buf = Buffer.from(base64, 'base64')
  if (buf.length === 0 || buf.length > MAX_CHUNK_BYTES * 2) throw new Error('chunk_invalido')

  let current = 0
  try {
    current = (await stat(partPath)).size
  } catch {
    // missing part file: restart from zero
  }
  if (current + buf.length > limitsFor(meta.kind)) throw new Error('ficheiro_demasiado_grande')

  await appendFile(partPath, buf)
  return current + buf.length
}

export async function finishUpload(uploadId: string): Promise<{ url: string; meta: FileMeta }> {
  await ensureDirs()
  const id = safeId(uploadId)
  if (!id) throw new Error('upload_invalido')
  const metaPath = path.join(TMP_DIR, id + META_EXT)
  const partPath = path.join(TMP_DIR, id + '.part')
  let meta: FileMeta
  try {
    meta = JSON.parse(await readFile(metaPath, 'utf8')) as FileMeta
  } catch {
    throw new Error('upload_invalido')
  }

  let size = 0
  try {
    size = (await stat(partPath)).size
  } catch {
    throw new Error('upload_invalido')
  }
  if (size === 0) throw new Error('ficheiro_vazio')
  if (size > limitsFor(meta.kind)) throw new Error('ficheiro_demasiado_grande')

  const finalName = id + safeExt(meta.fileName, meta.mime)
  await rename(partPath, path.join(UPLOADS_DIR, finalName))
  const finalMeta: FileMeta = { ...meta, size }
  await writeFile(path.join(UPLOADS_DIR, finalName + META_EXT), JSON.stringify(finalMeta), 'utf8')
  await unlink(metaPath).catch(() => {})
  return { url: `/api/files/${finalName}`, meta: finalMeta }
}

export async function abortUpload(uploadId: string): Promise<void> {
  const id = safeId(uploadId)
  if (!id) return
  await unlink(path.join(TMP_DIR, id + META_EXT)).catch(() => {})
  await unlink(path.join(TMP_DIR, id + '.part')).catch(() => {})
}

export async function readStoredFile(name: string): Promise<{ meta: FileMeta; bytes: Buffer } | null> {
  if (!/^[a-f0-9]{32}\.[a-z0-9.]{1,10}$/.test(name)) return null
  const filePath = path.join(UPLOADS_DIR, name)
  const metaPath = filePath + META_EXT
  try {
    const meta = JSON.parse(await readFile(metaPath, 'utf8')) as FileMeta
    const bytes = await readFile(filePath)
    return { meta, bytes }
  } catch {
    return null
  }
}
