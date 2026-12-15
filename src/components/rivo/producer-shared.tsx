'use client'

import { useState } from 'react'
import { Loader2, UploadCloud } from 'lucide-react'
import { imageToNormalizedDataUrl, uploadFileChunked } from '@/components/rivo/api'
import { statusLabel } from '@/lib/rivo'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'

// Sino de venda: dois tons curtos (A5 -> D6) via WebAudio. Best-effort —
// browsers sem audio ou com autoplay bloqueado simplesmente nao tocam.
function playSaleChime() {
  try {
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }
    const Ctx = w.AudioContext ?? w.webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const notes = [880, 1174.66]
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      const t0 = ctx.currentTime + i * 0.12
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.exponentialRampToValueAtTime(0.16, t0 + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t0)
      osc.stop(t0 + 0.4)
    })
    setTimeout(() => void ctx.close().catch(() => {}), 1200)
  } catch {
    // som e best-effort; o checkout nunca depende dele
  }
}

// Preferencia de som como external store (localStorage): evita setState em
// effects e divergencia de hidratacao — o server snapshot e sempre "som ligado".
const muteStore = {
  listeners: new Set<() => void>(),
  subscribe(listener: () => void) {
    muteStore.listeners.add(listener)
    return () => muteStore.listeners.delete(listener)
  },
  get(): boolean {
    try {
      return localStorage.getItem('rivo-sale-muted') === '1'
    } catch {
      return false
    }
  },
  set(value: boolean) {
    try {
      localStorage.setItem('rivo-sale-muted', value ? '1' : '0')
    } catch {
      // persistencia e best-effort
    }
    muteStore.listeners.forEach((l) => l())
  },
}
function subscribeMute(onChange: () => void): () => void {
  return muteStore.subscribe(onChange)
}
function getMuteSnapshot(): boolean {
  return muteStore.get()
}
function getMuteServerSnapshot(): boolean {
  return false
}

// Producers often paste "drive.google.com/..." without the scheme — normalise
// before sending so the API never rejects a valid-looking link.
function normalizeDeliveryLink(raw: string | null | undefined): string | null {
  const v = (raw ?? '').trim()
  if (!v) return null
  const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v.replace(/^\/+/, '')}`
  // Must look like a real URL: scheme + host with a dot, no spaces.
  return /^https?:\/\/[^\s]+\.[^\s]+/i.test(withScheme) ? withScheme : null
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    APPROVED: 'bg-[#ef233c]/15 text-red-200 border-[#ef233c]/40',
    PROOF_SENT: 'bg-yellow-500/10 text-yellow-200 border-yellow-500/40',
    PENDING: 'bg-white/10 text-zinc-300 border-white/20',
    REJECTED: 'bg-red-950/50 text-red-300 border-red-900',
  }
  return (
    <span className={`inline-flex px-2.5 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap ${map[status] ?? 'bg-white/10 text-zinc-300 border-white/20'}`}>
      {statusLabel(status)}
    </span>
  )
}

function StatCard({ label, value, hint, icon: Icon }: { label: string; value: string; hint?: string; icon: React.ComponentType<{ className?: string }> }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs uppercase tracking-widest text-zinc-500 font-manrope">{label}</span>
        <Icon className="w-4 h-4 text-[#ef233c]" />
      </div>
      <p className="text-2xl font-bold font-manrope text-white">{value}</p>
      {hint && <p className="text-xs text-zinc-500 mt-1">{hint}</p>}
    </div>
  )
}

function checkoutUrl(p: { id: string; slug?: string | null }) {
  if (typeof window === 'undefined') return ''
  return `${window.location.origin}/p/${p.slug ?? p.id}`
}

/* Upload de imagem com drag & drop, preview e remocao. */
function ImageUploadField({
  label,
  value,
  onChange,
  hint,
  maxMb = 5,
}: {
  label: string
  value: string | null
  onChange: (dataUrl: string | null) => void
  hint?: string
  maxMb?: number
}) {
  const { toast } = useToast()
  const [drag, setDrag] = useState(false)
  const [busy, setBusy] = useState(false)

  async function handleFile(file: File) {
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Envia uma imagem (JPG, PNG ou WEBP)', variant: 'destructive' })
      return
    }
    if (file.size > maxMb * 1024 * 1024) {
      toast({ title: `A imagem nao pode exceder ${maxMb} MB`, variant: 'destructive' })
      return
    }
    setBusy(true)
    try {
      // Compress client-side, then store on the server via chunked upload so
      // the DB keeps only a short URL (fast page loads, no 502 payloads).
      const normalized = await imageToNormalizedDataUrl(file, 1600)
      const blob = await (await fetch(normalized)).blob()
      const compressed = new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' })
      const res = await uploadFileChunked(compressed, 'IMAGE')
      onChange(res.url)
    } catch {
      toast({ title: 'Nao foi possivel carregar a imagem', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {value ? (
        <div className="rounded-lg border border-white/10 bg-black/40 p-2 relative group">
          <img src={value} alt={label} className="h-28 w-full rounded-md bg-black/40 object-contain" />
          <div className="absolute top-3 right-3 flex gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
            <label className="bg-black/80 border border-white/20 text-zinc-200 text-xs px-2 py-1 rounded cursor-pointer hover:bg-black">
              Substituir
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void handleFile(f)
                }}
              />
            </label>
            <button
              type="button"
              className="bg-black/80 border border-red-900 text-red-300 text-xs px-2 py-1 rounded hover:bg-black"
              onClick={() => onChange(null)}
            >
              Remover
            </button>
          </div>
        </div>
      ) : (
        <label
          onDragOver={(e) => {
            e.preventDefault()
            setDrag(true)
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDrag(false)
            const f = e.dataTransfer.files?.[0]
            if (f) void handleFile(f)
          }}
          className={`flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed p-5 cursor-pointer text-center transition-colors ${
            drag ? 'border-[#ef233c] bg-[#ef233c]/10' : 'border-white/20 hover:border-[#ef233c]'
          }`}
        >
          {busy ? <Loader2 className="w-5 h-5 text-[#ef233c] animate-spin" /> : <UploadCloud className="w-5 h-5 text-[#ef233c]" />}
          <span className="text-xs text-zinc-400">Arrasta a imagem aqui ou toca para escolher (ate {maxMb} MB)</span>
          {hint && <span className="text-[10px] text-zinc-600">{hint}</span>}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void handleFile(f)
            }}
          />
        </label>
      )}
    </div>
  )
}

export { ImageUploadField, StatusBadge, StatCard, checkoutUrl, getMuteServerSnapshot, getMuteSnapshot, muteStore, normalizeDeliveryLink, playSaleChime, subscribeMute }
