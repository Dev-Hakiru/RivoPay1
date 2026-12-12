import { requireUser, jsonError, handleRouteError } from '@/lib/session'
import { initUpload, appendChunk, finishUpload, abortUpload, limitsFor, MAX_CHUNK_BYTES } from '@/lib/storage'

// Chunked upload protocol. Every request body stays under ~1.4 MB of JSON so it
// passes through any proxy/gateway (the old single-request data URL POST of up
// to ~70 MB was what produced 502 errors when saving a product).
//
//  phase=init    { kind, fileName, mime, size }       -> { uploadId }
//  phase=chunk   { uploadId, data }  (base64 <=1 MB)  -> { received }
//  phase=finish  { uploadId }                         -> { url, fileName, size }
//  phase=abort   { uploadId }                         -> { ok }

type Body = {
  phase?: 'init' | 'chunk' | 'finish' | 'abort'
  kind?: 'IMAGE' | 'PRODUCT_FILE'
  fileName?: string
  mime?: string
  size?: number
  uploadId?: string
  data?: string
}

export async function POST(req: Request) {
  try {
    const user = await requireUser()
    const body = (await req.json()) as Body

    if (body.phase === 'init') {
      const kind = body.kind === 'PRODUCT_FILE' ? 'PRODUCT_FILE' : 'IMAGE'
      const fileName = typeof body.fileName === 'string' && body.fileName.trim() ? body.fileName.trim() : 'ficheiro'
      const mime = typeof body.mime === 'string' && body.mime ? body.mime : 'application/octet-stream'
      const size = Math.max(0, Math.round(Number(body.size) || 0))
      if (size > limitsFor(kind)) {
        return jsonError(kind === 'IMAGE' ? 'A imagem nao pode exceder 8 MB.' : 'O ficheiro nao pode exceder 50 MB.', 413)
      }
      const uploadId = await initUpload({ ownerId: user.id, kind, fileName, mime, size })
      return Response.json({ ok: true, uploadId, chunkSize: MAX_CHUNK_BYTES })
    }

    if (body.phase === 'chunk') {
      if (typeof body.uploadId !== 'string' || typeof body.data !== 'string') {
        return jsonError('Pedido de upload invalido.')
      }
      if (body.data.length > MAX_CHUNK_BYTES * 1.5) {
        return jsonError('Bloco demasiado grande.', 413)
      }
      // 🔒 SEGURANÇA [VULN-IDOR-UP]: o dono da sessão tem de ser o dono do upload.
      const received = await appendChunk(body.uploadId, body.data, user.id)
      return Response.json({ ok: true, received })
    }

    if (body.phase === 'finish') {
      if (typeof body.uploadId !== 'string') return jsonError('Pedido de upload invalido.')
      const { url, meta } = await finishUpload(body.uploadId, user.id)
      return Response.json({ ok: true, url, fileName: meta.fileName, size: meta.size })
    }

    if (body.phase === 'abort') {
      if (typeof body.uploadId === 'string') await abortUpload(body.uploadId, user.id)
      return Response.json({ ok: true })
    }

    return jsonError('Fase de upload desconhecida.')
  } catch (err) {
    const msg = err instanceof Error ? err.message : ''
    if (msg === 'ficheiro_demasiado_grande') return jsonError('O ficheiro nao pode exceder 50 MB.', 413)
    if (msg === 'upload_invalido' || msg === 'chunk_invalido' || msg === 'ficheiro_vazio') {
      return jsonError('O upload falhou ou expirou. Tenta enviar o ficheiro outra vez.', 409)
    }
    return handleRouteError(err)
  }
}
