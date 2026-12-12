'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, Gem, Loader2, Plus, Trash2, X, Zap } from 'lucide-react'
import { apiGet, apiSend, fileToDataUrl, type Integration, type Subscription, type SubscriptionPayment } from '@/components/rivo/api'
import { PLANS, fmtDate, fmtDateTime, kz, planLabel } from '@/lib/rivo'
import { SubscriptionBadge } from '@/components/rivo/chrome'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/use-toast'
import { StatusBadge } from './producer-shared'

/* ================= Integracoes ================= */

type ProducerWebhook = {
  id: string
  url: string
  secret: string | null
  events: string[]
  active: boolean
  createdAt: string
  lastDeliveries: Array<{ id: string; event: string; status: string; statusCode: number | null; error: string | null; createdAt: string }>
}

// Payment routing is platform-managed: entities are fixed and the payment
// reference is defined manually by the producer on each product (wizard).
function IntegrationsSection() {
  const { toast } = useToast()
  const [loading, setLoading] = useState(true)
  const [paypayActive, setPaypayActive] = useState(true)
  const [ekwanzaActive, setEkwanzaActive] = useState(true)
  const [pixelId, setPixelId] = useState('')
  const [utmifyToken, setUtmifyToken] = useState('')
  const [utmifyActive, setUtmifyActive] = useState(true)
  const [webhooks, setWebhooks] = useState<ProducerWebhook[]>([])
  const [hookUrl, setHookUrl] = useState('')
  const [hookSecret, setHookSecret] = useState('')
  const [hookEvents, setHookEvents] = useState<string[]>(['order.created', 'order.approved'])
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const [intg, hooks] = await Promise.all([
        apiGet<{ integrations: Integration[] }>('/api/integrations'),
        apiGet<{ webhooks: ProducerWebhook[] }>('/api/webhooks/mine').catch(() => ({ webhooks: [] as ProducerWebhook[] })),
      ])
      setPaypayActive(intg.integrations.find((i) => i.provider === 'PAYPAY')?.active ?? true)
      setEkwanzaActive(intg.integrations.find((i) => i.provider === 'EKWANZA')?.active ?? true)
      setPixelId(intg.integrations.find((i) => i.provider === 'META_PIXEL')?.pixelId ?? '')
      const uf = intg.integrations.find((i) => i.provider === 'UTMIFY')
      setUtmifyToken(uf?.accessToken ?? '')
      setUtmifyActive(uf?.active ?? true)
      setWebhooks(hooks.webhooks)
    } catch {
      toast({ title: 'Nao foi possivel carregar as integracoes', description: 'Tenta recarregar a pagina.', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])

  async function toggleMethod(provider: 'PAYPAY' | 'EKWANZA', active: boolean) {
    // Optimista: o toggle responde de imediato; revierte se o servidor falhar.
    if (provider === 'PAYPAY') setPaypayActive(active)
    else setEkwanzaActive(active)
    try {
      await apiSend('/api/integrations', 'PUT', { integrations: [{ provider, active }] })
      toast({
        title: active ? 'Metodo activado' : 'Metodo desactivado',
        description: active
          ? 'O checkout volta a aceitar encomendas por este metodo.'
          : 'Novas encomendas passam a usar o outro metodo activo (se existir).',
      })
    } catch (e) {
      if (provider === 'PAYPAY') setPaypayActive(!active)
      else setEkwanzaActive(!active)
      toast({ title: 'Erro ao guardar', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    }
  }

  async function saveTracking() {
    setBusy(true)
    try {
      await apiSend('/api/integrations', 'PUT', {
        integrations: [
          { provider: 'META_PIXEL', pixelId, active: Boolean(pixelId.trim()) },
          { provider: 'UTMIFY', accessToken: utmifyToken, active: utmifyActive },
        ],
      })
      toast({ title: 'Integracoes de rastreamento guardadas', description: 'Os eventos disparam quando o pagamento e confirmado.' })
    } catch (e) {
      toast({ title: 'Erro ao guardar', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  async function addWebhook() {
    setBusy(true)
    try {
      await apiSend('/api/webhooks/mine', 'POST', { url: hookUrl, secret: hookSecret || undefined, events: hookEvents })
      setHookUrl('')
      setHookSecret('')
      toast({ title: 'Webhook adicionado', description: 'Vais receber os eventos seleccionados neste endpoint.' })
      await load()
    } catch (e) {
      toast({ title: 'Erro ao adicionar', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  async function testWebhook(id: string) {
    try {
      const res = await apiSend<{ ok: boolean; statusCode?: number | null; error?: string | null }>('/api/webhooks/mine', 'POST', { action: 'test', id })
      toast({
        title: res.ok ? 'Evento de teste entregue' : 'Evento de teste falhou',
        description: res.ok ? `HTTP ${res.statusCode ?? 200} — verifica o teu endpoint.` : res.error ?? 'Verifica se o URL responde com HTTPS.',
        variant: res.ok ? 'default' : 'destructive',
      })
      await load()
    } catch (e) {
      toast({ title: 'Erro no teste', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    }
  }

  async function deleteWebhook(id: string) {
    try {
      await apiSend(`/api/webhooks/mine?id=${encodeURIComponent(id)}`, 'DELETE')
      toast({ title: 'Webhook removido' })
      await load()
    } catch (e) {
      toast({ title: 'Erro ao remover', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    }
  }

  async function toggleWebhook(id: string, active: boolean) {
    setWebhooks((prev) => prev.map((w) => (w.id === id ? { ...w, active } : w)))
    try {
      await apiSend('/api/webhooks/mine', 'PATCH', { id, active })
    } catch (e) {
      setWebhooks((prev) => prev.map((w) => (w.id === id ? { ...w, active: !active } : w)))
      toast({ title: 'Erro ao guardar', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    }
  }

  if (loading) {
    return (
      <div className="py-24 grid place-items-center">
        <Loader2 className="size-6 animate-spin text-zinc-500" />
      </div>
    )
  }

  const EVENT_LABELS: Array<{ id: string; label: string; hint: string }> = [
    { id: 'order.created', label: 'order.created', hint: 'compra registada no checkout (aguarda comprovativo)' },
    { id: 'order.approved', label: 'order.approved', hint: 'pagamento confirmado (manual ou pelo agente)' },
  ]

  return (
    <div className="space-y-8 max-w-3xl">
      <div>
        <h2 className="text-2xl font-bold font-manrope text-white">Integrações</h2>
        <p className="text-sm text-zinc-500">Métodos de pagamento, rastreamento de conversões e webhooks — tudo num só sítio.</p>
      </div>

      {/* ===== Metodos de pagamento ===== */}
      <section className="space-y-4">
        <div>
          <h3 className="font-semibold font-manrope text-white">Métodos de pagamento</h3>
          <p className="text-sm text-zinc-500 mt-0.5">Activa ou desactiva os métodos aceites nos teus checkouts. Desactivar um método redirecciona o comprador para o outro activo; sem métodos activos, o checkout bloqueia.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* PayPay */}
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center rounded-lg bg-white px-3 py-1.5">
                <img src="/logos/paypay.webp" alt="PayPay Africa" className="h-6 w-auto" />
              </span>
              <Switch checked={paypayActive} onCheckedChange={(v) => void toggleMethod('PAYPAY', v)} aria-label="Activar PayPay" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-xs text-zinc-500 uppercase tracking-widest">Entidade</p>
                <p className="font-mono text-lg font-bold text-white">10116</p>
              </div>
              <div>
                <p className="text-xs text-zinc-500 uppercase tracking-widest">Referência</p>
                <p className="text-zinc-300">Por produto</p>
              </div>
            </div>
            <p className={`text-xs ${paypayActive ? 'text-emerald-400' : 'text-zinc-500'}`}>
              {paypayActive ? 'Activo — o checkout aceita encomendas PayPay.' : 'Desactivado — novas encomendas usam E-Kwanza (se activo).'}
            </p>
          </div>

          {/* E-Kwanza */}
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center rounded-lg bg-white px-3 py-1.5">
                <img src="/logos/ekwanza.webp" alt="E-Kwanza" className="h-6 w-auto" />
              </span>
              <Switch checked={ekwanzaActive} onCheckedChange={(v) => void toggleMethod('EKWANZA', v)} aria-label="Activar E-Kwanza" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-xs text-zinc-500 uppercase tracking-widest">Entidade</p>
                <p className="font-mono text-lg font-bold text-white">525</p>
              </div>
              <div>
                <p className="text-xs text-zinc-500 uppercase tracking-widest">Referência</p>
                <p className="text-zinc-300">Por produto</p>
              </div>
            </div>
            <p className={`text-xs ${ekwanzaActive ? 'text-emerald-400' : 'text-zinc-500'}`}>
              {ekwanzaActive ? 'Activo — o checkout aceita encomendas E-Kwanza.' : 'Desactivado — novas encomendas usam PayPay (se activo).'}
            </p>
          </div>
        </div>
        {!paypayActive && !ekwanzaActive && (
          <div className="rounded-xl border border-[#ef233c]/40 bg-[#ef233c]/[0.08] p-4 text-sm text-red-200">
            Ambos os métodos estão desactivados: nenhum comprador consegue concluir o checkout até activares pelo menos um.
          </div>
        )}
      </section>

      {/* ===== Rastreamento de conversoes ===== */}
      <section className="space-y-4">
        <div>
          <h3 className="font-semibold font-manrope text-white">Rastreamento de conversões</h3>
          <p className="text-sm text-zinc-500 mt-0.5">Pixel e eventos de compra enviados quando o pagamento é confirmado.</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5 space-y-5">
          {/* Meta Pixel */}
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center rounded-lg bg-white/[0.06] px-3 py-1.5">
                <img src="/logos/meta-pixel.png" alt="Meta Pixel" className="h-6 w-auto" />
              </span>
              <div>
                <p className="font-medium text-white text-sm">Meta Pixel + Conversions API</p>
                <p className="text-xs text-zinc-500">Eventos PageView e InitiateCheckout no checkout; Purchase via CAPI na aprovação.</p>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="intg-pixel">ID do Pixel</Label>
              <Input id="intg-pixel" className="bg-white/5 border-white/10" placeholder="Ex.: 1234567890123456" value={pixelId} onChange={(e) => setPixelId(e.target.value)} />
            </div>
          </div>

          {/* UTMify */}
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center rounded-lg bg-white px-3 py-1.5">
                <img src="/logos/utmify.webp" alt="Utmify" className="h-6 w-auto" />
              </span>
              <div className="flex-1">
                <p className="font-medium text-white text-sm">UTMify</p>
                <p className="text-xs text-zinc-500">Atribui cada venda aprovada à campanha UTM correcta.</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-zinc-400">Activo</span>
                <Switch checked={utmifyActive} onCheckedChange={setUtmifyActive} aria-label="Activar UTMify" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="intg-utmify">Token de API</Label>
              <Input id="intg-utmify" type="password" className="bg-white/5 border-white/10" placeholder="Token da aplicacao UTMify" value={utmifyToken} onChange={(e) => setUtmifyToken(e.target.value)} />
            </div>
          </div>

          <Button className="bg-[#ef233c] hover:bg-red-700 text-white" disabled={busy} onClick={() => void saveTracking()}>
            Guardar rastreamento
          </Button>
        </div>
      </section>

      {/* ===== Webhooks ===== */}
      <section className="space-y-4">
        <div>
          <h3 className="font-semibold font-manrope text-white">Webhooks</h3>
          <p className="text-sm text-zinc-500 mt-0.5">Recebe os eventos das tuas vendas no teu sistema. Entregas assinadas com HMAC-SHA256 no cabeçalho <span className="font-mono text-zinc-300">X-Rivo-Signature</span> quando definires um secret.</p>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5 space-y-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center rounded-lg overflow-hidden">
              <img src="/logos/webhook.png" alt="Webhook" className="h-9 w-9 object-cover" />
            </span>
            <p className="text-sm text-zinc-300">Endpoint HTTPS que recebe um POST JSON por evento. Máximo de 5 por produtor.</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="hook-url">URL do endpoint (HTTPS)</Label>
              <Input id="hook-url" className="bg-white/5 border-white/10" placeholder="https://teu-sistema.com/rivo" value={hookUrl} onChange={(e) => setHookUrl(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hook-secret">Secret HMAC (opcional)</Label>
              <Input id="hook-secret" className="bg-white/5 border-white/10" placeholder="Frase secreta para assinar" value={hookSecret} onChange={(e) => setHookSecret(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {EVENT_LABELS.map((ev) => {
              const on = hookEvents.includes(ev.id)
              return (
                <label
                  key={ev.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                    on ? 'border-[#ef233c]/50 bg-[#ef233c]/[0.08]' : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={on}
                    onChange={() => setHookEvents((prev) => (on ? prev.filter((x) => x !== ev.id) : [...prev, ev.id]))}
                  />
                  <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded border ${on ? 'border-[#ef233c] bg-[#ef233c] text-white' : 'border-white/20'}`}>
                    {on && <Check className="size-3" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-mono text-xs text-white">{ev.label}</span>
                    <span className="block text-[11px] text-zinc-500">{ev.hint}</span>
                  </span>
                </label>
              )
            })}
          </div>

          <Button className="bg-[#ef233c] hover:bg-red-700 text-white" disabled={busy || hookEvents.length === 0} onClick={() => void addWebhook()}>
            <Plus className="w-4 h-4 mr-1" /> Adicionar webhook
          </Button>
        </div>

        {webhooks.length > 0 && (
          <div className="space-y-3">
            {webhooks.map((w) => (
              <div key={w.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-sm text-white" title={w.url}>{w.url}</p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      {w.events.map((ev) => (
                        <span key={ev} className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-zinc-300">{ev}</span>
                      ))}
                      {w.secret && <span className="text-[10px] text-zinc-500">assinado com secret</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" className="border-white/10 text-zinc-300 hover:bg-white/5" onClick={() => void testWebhook(w.id)}>
                      <Zap className="w-3.5 h-3.5 mr-1" /> Testar
                    </Button>
                    <Button variant="outline" size="sm" className="border-red-500/30 text-red-300 hover:bg-red-500/10" onClick={() => void deleteWebhook(w.id)}>
                      <Trash2 className="w-3.5 h-3.5 mr-1" /> Remover
                    </Button>
                    <Switch checked={w.active} onCheckedChange={(v) => void toggleWebhook(w.id, v)} aria-label="Activar webhook" />
                  </div>
                </div>
                {w.lastDeliveries.length > 0 && (
                  <div className="border-t border-white/5 pt-2 space-y-1">
                    {w.lastDeliveries.slice(0, 3).map((d) => (
                      <div key={d.id} className="flex items-center gap-2 text-[11px] text-zinc-500">
                        <span className={`size-1.5 rounded-full ${d.status === 'SUCCESS' ? 'bg-emerald-400' : 'bg-red-400'}`} />
                        <span className="font-mono text-zinc-400">{d.event}</span>
                        <span>{d.status === 'SUCCESS' ? `entregue (HTTP ${d.statusCode ?? 200})` : `falhou${d.statusCode ? ` (HTTP ${d.statusCode})` : ''}${d.error ? `: ${d.error.slice(0, 60)}` : ''}`}</span>
                        <span className="ml-auto">{fmtDateTime(d.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ===== Como funciona ===== */}
      <div className="rounded-xl border border-[#ef233c]/30 bg-[#ef233c]/[0.05] p-5 space-y-2">
        <h3 className="font-semibold font-manrope text-white text-sm">Como funciona</h3>
        <ul className="text-sm text-zinc-300 space-y-1.5 list-disc list-inside">
          <li>A entidade é fixa para toda a plataforma: PayPay 10116 e E-Kwanza 525.</li>
          <li>A referência de pagamento é adicionada por ti, ao criar ou editar cada produto; sem referência, a RIVO gera uma automática por encomenda.</li>
          <li>O evento <span className="font-mono">order.created</span> dispara logo no checkout (notificação de compra); <span className="font-mono">order.approved</span>, Meta Purchase e UTMify disparam quando o pagamento é confirmado.</li>
          <li>O nome do titular não é mostrado ao comprador em lado nenhum do checkout.</li>
        </ul>
      </div>
    </div>
  )
}

/* ================= Assinatura ================= */

function SubscriptionSection() {
  const { toast } = useToast()
  const [sub, setSub] = useState<Subscription | null>(null)
  const [payments, setPayments] = useState<SubscriptionPayment[]>([])
  const [pendingPayment, setPendingPayment] = useState<SubscriptionPayment | null>(null)
  const [busy, setBusy] = useState(false)

  async function load() {
    const data = await apiGet<{ subscription: Subscription | null; payments: SubscriptionPayment[] }>('/api/subscription')
    setSub(data.subscription)
    setPayments(data.payments)
    const pending = data.payments.find((p) => p.status === 'PENDING' && !p.proofUrl)
    setPendingPayment(pending ?? null)
  }

  useEffect(() => {
    void load()
  }, [])

  async function choosePlan(planId: string) {
    setBusy(true)
    try {
      const res = await apiSend<{ payment: SubscriptionPayment }>('/api/subscription', 'POST', { plan: planId, provider: 'PAYPAY' })
      setPendingPayment(res.payment)
      toast({ title: 'Referencia gerada', description: 'Paga a mensalidade e envia o comprovativo para activacao.' })
      await load()
    } catch (e) {
      toast({ title: 'Erro', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  async function uploadProof(file: File) {
    if (!pendingPayment) return
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: 'O comprovativo nao pode exceder 10 MB', variant: 'destructive' })
      return
    }
    setBusy(true)
    try {
      const dataUrl = await fileToDataUrl(file)
      await apiSend('/api/subscription/proof', 'POST', { paymentId: pendingPayment.id, proofName: file.name, proofUrl: dataUrl })
      toast({ title: 'Comprovativo enviado com sucesso.', description: 'A equipa RIVO vai confirmar e activar a tua assinatura por 30 dias.' })
      setPendingPayment(null)
      await load()
    } catch (e) {
      toast({ title: 'Erro', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const daysLeft = sub ? Math.max(0, Math.ceil((new Date(sub.expiresAt).getTime() - Date.now()) / 86400000)) : 0

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold font-manrope text-white">Assinatura</h2>
        <p className="text-sm text-zinc-500">Gestao da conta e da assinatura. Sem comissao RIVO sobre as vendas — apenas mensalidade.</p>
      </div>

      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Gem className="w-8 h-8 text-[#ef233c]" />
          <div>
            <div className="flex items-center gap-3">
              <p className="font-semibold text-white font-manrope">{sub ? planLabel(sub.plan) : 'Sem plano'}</p>
              <SubscriptionBadge subscription={sub} />
            </div>
            <p className="text-sm text-zinc-500 mt-1">
              {sub ? `Valida ate ${fmtDate(sub.expiresAt)} (${daysLeft} dia${daysLeft === 1 ? '' : 's'})` : 'Cria a tua assinatura para vender.'}
            </p>
          </div>
        </div>
      </div>

      {pendingPayment && (
        <div className="rounded-xl border border-[#ef233c]/50 bg-[#ef233c]/[0.08] p-6 space-y-3">
          <h3 className="font-semibold font-manrope text-white">Pagamento da assinatura RIVO</h3>
          <div className="flex flex-wrap gap-6 text-sm text-zinc-300">
            <div>
              <p className="text-xs text-zinc-500 uppercase tracking-widest">Entidade</p>
              <p className="text-xl font-bold font-manrope text-white">{pendingPayment.entity}</p>
            </div>
            <div>
              <p className="text-xs text-zinc-500 uppercase tracking-widest">Referencia</p>
              <p className="text-xl font-bold font-manrope text-[#ef233c]">{pendingPayment.reference}</p>
            </div>
            <div>
              <p className="text-xs text-zinc-500 uppercase tracking-widest">Valor</p>
              <p className="text-xl font-bold font-manrope text-white">{kz(pendingPayment.amountKz)}</p>
            </div>
          </div>
          <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-white/20 p-4 cursor-pointer hover:border-[#ef233c] transition-colors text-sm text-zinc-400">
            <UploadCloudIcon /> Carregar comprovativo de assinatura (ate 10 MB)
            <input
              type="file"
              accept="image/*,application/pdf"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void uploadProof(f)
              }}
            />
          </label>
          <p className="text-xs text-zinc-500">Pagamento de assinatura RIVO. A activacao acontece apos aprovacao do comprovativo pela equipa.</p>
        </div>
      )}

      <div>
        <h3 className="font-semibold font-manrope text-white mb-4">Planos em Kwanzas</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`relative p-6 rounded-xl flex flex-col border ${
                plan.highlight ? 'border-[#ef233c] bg-zinc-900/40 shadow-[0_0_30px_rgba(239,35,60,0.1)]' : 'border-zinc-800 bg-black'
              }`}
            >
              {plan.highlight && (
                <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-[#ef233c] text-white text-[10px] font-bold uppercase tracking-widest px-3 py-0.5 rounded-full font-manrope">
                  Recomendado
                </div>
              )}
              <h4 className="font-bold font-manrope text-white">{plan.name}</h4>
              <p className="text-xs text-zinc-500 mb-3 mt-1">{plan.tagline}</p>
              <p className="text-3xl font-bold font-manrope text-white mb-1">
                {new Intl.NumberFormat('pt-PT').format(plan.priceKz)} <span className="text-sm text-zinc-500">Kz/mes</span>
              </p>
              <ul className="text-xs text-zinc-400 space-y-1.5 my-4 flex-1">
                {plan.features.map((f) => (
                  <li key={f} className="flex gap-2"><Check className="w-3 h-3 text-[#ef233c] shrink-0 mt-0.5" /> {f}</li>
                ))}
              </ul>
              <Button
                className={plan.highlight ? 'bg-[#ef233c] hover:bg-red-700 text-white' : 'bg-white/5 border border-white/10 text-white hover:bg-white/10'}
                disabled={busy}
                onClick={() => void choosePlan(plan.id)}
              >
                {sub?.plan === plan.id ? 'Renovar 30 dias' : 'Escolher plano'}
              </Button>
            </div>
          ))}
        </div>
      </div>

      {payments.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] max-h-72 overflow-y-auto thin-scroll">
          <div className="p-4 border-b border-white/5">
            <h3 className="font-semibold font-manrope text-white">Historico de pagamentos de assinatura</h3>
          </div>
          {payments.map((p) => (
            <div key={p.id} className="flex items-center gap-3 p-3 border-b border-white/5 last:border-0 text-sm">
              <span className="text-zinc-300 flex-1">{planLabel(p.plan)} &middot; {kz(p.amountKz)}</span>
              <span className="text-xs text-zinc-600">Ref. {p.reference}</span>
              <span className="text-xs text-zinc-600 hidden sm:block">{fmtDate(p.createdAt)}</span>
              <StatusBadge status={p.status} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function UploadCloudIcon() {
  return <svg className="w-4 h-4 text-[#ef233c]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" /><path d="M12 12v9" /><path d="m16 16-4-4-4 4" /></svg>
}

export { IntegrationsSection, SubscriptionSection }
export type { ProducerWebhook }
