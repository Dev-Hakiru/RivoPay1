'use client'

import { useCallback, useEffect, useState } from 'react'
import { Activity, Check, Download, FileText, Radar, RefreshCw, Search, ShoppingCart, X } from 'lucide-react'
import { apiGet, apiSend, downloadCsv, type Bump, type Customer, type Integration, type OrderFull, type OrderRow, type Product } from '@/components/rivo/api'
import { fmtDate, fmtDateTime, kz, providerLabel, statusLabel } from '@/lib/rivo'
import { AiAnalysisPanel, AiVerdictBadge } from '@/components/rivo/ai-panel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { StatusBadge } from './producer-shared'

/* ================= Vendas ================= */

function SalesSection() {
  const { toast } = useToast()
  const [orders, setOrders] = useState<OrderRow[]>([])
  const [loading, setLoading] = useState(true)
  const [days, setDays] = useState('30')
  const [status, setStatus] = useState('all')
  const [q, setQ] = useState('')
  const [detail, setDetail] = useState<OrderFull | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [acting, setActing] = useState(false)

  async function load() {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (Number(days) > 0) params.set('days', days)
      if (status !== 'all') params.set('status', status)
      if (q.trim()) params.set('q', q.trim())
      const data = await apiGet<{ orders: OrderRow[] }>(`/api/orders?${params.toString()}`)
      setOrders(data.orders)
    } catch (e) {
      toast({ title: 'Erro ao carregar vendas', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()

  }, [days, status])

  async function openDetail(id: string) {
    const data = await apiGet<{ order: OrderFull }>(`/api/orders/${id}`)
    setDetail(data.order)
    setRejectReason('')
  }

  async function act(action: 'approve' | 'reject') {
    if (!detail) return
    setActing(true)
    try {
      await apiSend(`/api/orders/${detail.id}`, 'PATCH', { action, reason: rejectReason })
      toast({
        title: action === 'approve' ? 'Pagamento confirmado manualmente.' : 'Pagamento marcado como nao confirmado.',
        description: action === 'approve' ? 'O comprador ja pode aceder ao produto.' : 'O comprador vera a mensagem de erro na pagina da encomenda.',
      })
      setDetail(null)
      await load()
    } catch (e) {
      toast({ title: 'Erro', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setActing(false)
    }
  }

  function exportCsv() {
    downloadCsv(
      'rivo-vendas.csv',
      orders.map((o) => ({
        Numero: o.number,
        Produto: o.productTitle,
        Comprador: o.buyerName,
        Email: o.buyerEmail,
        Valor: o.totalKz,
        Estado: statusLabel(o.status),
        Metodo: providerLabel(o.provider),
        Data: fmtDateTime(o.createdAt),
      })),
    )
  }

  const approvedKz = orders.filter((o) => o.status === 'APPROVED').reduce((acc, o) => acc + o.totalKz, 0)

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold font-manrope text-white">Vendas</h2>
          <p className="text-sm text-zinc-500">
            {orders.length} encomendas &middot; {kz(approvedKz)} aprovadas no periodo
          </p>
        </div>
        <Button variant="outline" size="sm" className="border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10" onClick={exportCsv}>
          <Download className="w-4 h-4 mr-1" /> Exportar CSV
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-600 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            className="bg-white/5 border-white/10 pl-9"
            placeholder="Pesquisar por numero, cliente, email ou produto"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
          />
        </div>
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger className="w-full sm:w-44 bg-white/5 border-white/10 text-white"><SelectValue /></SelectTrigger>
          <SelectContent className="bg-black border-white/10 text-white">
            <SelectItem value="7">Ultimos 7 dias</SelectItem>
            <SelectItem value="15">Ultimos 15 dias</SelectItem>
            <SelectItem value="30">Ultimos 30 dias</SelectItem>
            <SelectItem value="0">Todo o periodo</SelectItem>
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-full sm:w-48 bg-white/5 border-white/10 text-white"><SelectValue /></SelectTrigger>
          <SelectContent className="bg-black border-white/10 text-white">
            <SelectItem value="all">Todos os estados</SelectItem>
            <SelectItem value="PENDING">Aguarda pagamento</SelectItem>
            <SelectItem value="PROOF_SENT">Comprovativo em analise</SelectItem>
            <SelectItem value="APPROVED">Aprovadas</SelectItem>
            <SelectItem value="REJECTED">Nao confirmadas</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {loading ? (
        <p className="text-sm text-zinc-500">A carregar vendas...</p>
      ) : orders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 p-12 text-center">
          <ShoppingCart className="w-10 h-10 text-zinc-700 mx-auto mb-3" />
          <p className="text-zinc-400">Apenas encomendas com pagamento aprovado aparecem nos totais. Nenhuma encomenda encontrada com estes filtros.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] max-h-[34rem] overflow-y-auto thin-scroll">
          {orders.map((o) => (
            <button
              key={o.id}
              onClick={() => void openDetail(o.id)}
              className="w-full flex items-center gap-3 p-4 border-b border-white/5 last:border-0 text-left hover:bg-white/[0.03] transition-colors"
            >
              <span className="text-xs text-zinc-600 font-mono w-14 shrink-0">#{o.number}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white font-medium truncate">{o.productTitle}</p>
                <p className="text-xs text-zinc-500 truncate">{o.buyerName} &middot; {o.buyerEmail}</p>
              </div>
              <span className="text-sm text-white font-semibold font-manrope whitespace-nowrap">{kz(o.totalKz)}</span>
              <StatusBadge status={o.status} />
              <span className="text-xs text-zinc-600 whitespace-nowrap hidden sm:block">{fmtDate(o.createdAt)}</span>
            </button>
          ))}
        </div>
      )}

      <Dialog open={Boolean(detail)} onOpenChange={(v) => !v && setDetail(null)}>
        <DialogContent className="bg-black border-white/10 text-white max-w-xl max-h-[85vh] overflow-y-auto thin-scroll">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle className="font-manrope flex items-center gap-3">
                  Encomenda #{detail.number} <StatusBadge status={detail.status} />
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-3 text-zinc-300">
                  <div><p className="text-zinc-600 text-xs">Produto</p>{detail.productTitle ?? ''}</div>
                  <div><p className="text-zinc-600 text-xs">Total</p><span className="font-bold text-white font-manrope">{kz(detail.totalKz)}</span></div>
                  <div><p className="text-zinc-600 text-xs">Comprador</p>{detail.buyerName}</div>
                  <div><p className="text-zinc-600 text-xs">Email / Telefone</p>{detail.buyerEmail} {detail.buyerPhone ? ` / ${detail.buyerPhone}` : ''}</div>
                  <div><p className="text-zinc-600 text-xs">Metodo</p>{providerLabel(detail.provider)}</div>
                  <div><p className="text-zinc-600 text-xs">Dados de pagamento</p>Entidade {detail.entity} / Ref. {detail.reference}</div>
                  <div><p className="text-zinc-600 text-xs">Criada</p>{fmtDateTime(detail.createdAt)}</div>
                  <div><p className="text-zinc-600 text-xs">Revista</p>{detail.reviewedAt ? fmtDateTime(detail.reviewedAt) : '-'}</div>
                </div>

                {(detail.utmSource || detail.utmMedium || detail.utmCampaign || detail.srcParam || detail.sckParam) && (
                  <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
                    <p className="text-xs uppercase tracking-widest text-zinc-500 mb-2 font-manrope">Origem (UTM)</p>
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      {detail.utmSource && <Badge variant="outline" className="border-white/15 text-zinc-400">utm_source: {detail.utmSource}</Badge>}
                      {detail.utmMedium && <Badge variant="outline" className="border-white/15 text-zinc-400">utm_medium: {detail.utmMedium}</Badge>}
                      {detail.utmCampaign && <Badge variant="outline" className="border-white/15 text-zinc-400">utm_campaign: {detail.utmCampaign}</Badge>}
                      {detail.utmContent && <Badge variant="outline" className="border-white/15 text-zinc-400">utm_content: {detail.utmContent}</Badge>}
                      {detail.utmTerm && <Badge variant="outline" className="border-white/15 text-zinc-400">utm_term: {detail.utmTerm}</Badge>}
                      {detail.srcParam && <Badge variant="outline" className="border-white/15 text-zinc-400">src: {detail.srcParam}</Badge>}
                      {detail.sckParam && <Badge variant="outline" className="border-white/15 text-zinc-400">sck: {detail.sckParam}</Badge>}
                    </div>
                  </div>
                )}

                {detail.rejectReason && (
                  <div className="rounded-lg border border-red-900 bg-red-950/40 p-3 text-red-200 text-xs">
                    Motivo da nao confirmacao: {detail.rejectReason}
                  </div>
                )}

                {detail.proofUrl && detail.proofUrl.startsWith('data:image') && (
                  <AiAnalysisPanel order={detail} onChanged={() => void openDetail(detail.id)} />
                )}

                {detail.proofUrl && (
                  <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
                    <p className="text-xs uppercase tracking-widest text-zinc-500 mb-2 font-manrope">
                      Comprovativo {detail.proofName ? `(${detail.proofName})` : ''}
                    </p>
                    {detail.proofUrl.startsWith('data:image') ? (

                      <img src={detail.proofUrl} alt="Comprovativo de pagamento" className="max-h-64 rounded-lg border border-white/10" />
                    ) : (
                      <a href={detail.proofUrl} target="_blank" rel="noopener noreferrer" className="text-[#ef233c] underline underline-offset-4 text-sm">
                        Abrir comprovativo (PDF)
                      </a>
                    )}
                  </div>
                )}

                <div className="space-y-2 pt-2 border-t border-white/10">
                  <p className="text-xs text-zinc-500">Confere o comprovativo no extrato antes de aprovar. A analise automatica com erro exige revisao humana.</p>
                  {(detail.status === 'PROOF_SENT' || detail.status === 'PENDING' || detail.status === 'REJECTED') && (
                    <>
                      <Input
                        className="bg-white/5 border-white/10"
                        placeholder="Motivo (apenas ao recusar)"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                      />
                      <div className="flex gap-2">
                        <Button className="flex-1 bg-[#ef233c] hover:bg-red-700 text-white" disabled={acting} onClick={() => void act('approve')}>
                          <Check className="w-4 h-4 mr-1" /> Aprovar pagamento
                        </Button>
                        <Button className="flex-1 border border-white/15 bg-white/5 hover:bg-white/10 text-zinc-300" disabled={acting} onClick={() => void act('reject')}>
                          <X className="w-4 h-4 mr-1" /> Recusar
                        </Button>
                      </div>
                    </>
                  )}
                  {detail.status === 'APPROVED' && (
                    <Button variant="outline" className="w-full border-white/15 bg-white/5 text-zinc-300" onClick={() => void act('approve')}>
                      <RefreshCw className="w-4 h-4 mr-1" /> Manter aprovada / Revalidar
                    </Button>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

/* ================= Comprovativos (analise IA) ================= */

export function ProofsSection({ adminView = false }: { adminView?: boolean }) {
  const { toast } = useToast()
  const [orders, setOrders] = useState<OrderRow[]>([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('PROOF_SENT')
  const [detail, setDetail] = useState<OrderFull | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [acting, setActing] = useState(false)

  async function load() {
    setLoading(true)
    try {
      const params = new URLSearchParams({ days: '0' })
      if (adminView) params.set('scope', 'all')
      if (statusFilter !== 'all') params.set('status', statusFilter)
      const data = await apiGet<{ orders: OrderRow[] }>(`/api/orders?${params.toString()}`)
      setOrders(data.orders)
    } catch (e) {
      toast({ title: 'Erro ao carregar comprovativos', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [statusFilter, adminView])

  async function openDetail(id: string) {
    try {
      const data = await apiGet<{ order: OrderFull }>(`/api/orders/${id}`)
      setDetail(data.order)
      setRejectReason('')
    } catch {
      toast({ title: 'Erro ao abrir encomenda', variant: 'destructive' })
    }
  }

  async function act(action: 'approve' | 'reject') {
    if (!detail) return
    setActing(true)
    const num = detail.number
    const buyer = detail.buyerName
    try {
      await apiSend(`/api/orders/${detail.id}`, 'PATCH', { action, reason: rejectReason })
      toast({
        title: action === 'approve' ? `Encomenda #${num} aprovada` : `Encomenda #${num} recusada`,
        description:
          action === 'approve'
            ? `Webhooks, Meta e UTMify disparados. ${buyer} saiu da fila de comprovativos: ve a encomenda em "Comprovativos > Aprovados", em "Encomendas" e o cliente em "Clientes".`
            : `A encomenda saiu da fila "Aguardam analise": encontra-la em "Comprovativos > Recusados" ou com o filtro "Todos".`,
        duration: 8000,
      })
      setDetail(null)
      await load()
    } catch (e) {
      toast({ title: 'Erro', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setActing(false)
    }
  }

  const verdictBadge = (v: string | null | undefined) => {
    if (!v) return null
    return <AiVerdictBadge verdict={v} />
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold font-manrope text-white">Comprovativos</h2>
        <p className="text-sm text-zinc-500">
          {adminView
            ? 'Fila global de comprovativos de todas as lojas, com analise por IA antes de aprovar cada venda.'
            : 'Analisa os comprovativos enviados pelos compradores com ajuda da IA e aprova as vendas com um toque.'}
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-56 bg-white/5 border-white/10 text-white"><SelectValue /></SelectTrigger>
          <SelectContent className="bg-black border-white/10 text-white">
            <SelectItem value="PROOF_SENT">Aguardam analise</SelectItem>
            <SelectItem value="APPROVED">Aprovados</SelectItem>
            <SelectItem value="REJECTED">Recusados</SelectItem>
            <SelectItem value="all">Todos</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" size="icon" className="border-white/10 bg-white/5 text-zinc-300" onClick={() => void load()} aria-label="Actualizar">
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </Button>
      </div>

      {loading ? (
        <p className="text-sm text-zinc-500">A carregar comprovativos...</p>
      ) : orders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 p-12 text-center">
          <FileText className="w-10 h-10 text-zinc-700 mx-auto mb-3" />
          <p className="text-zinc-400 font-medium">Sem comprovativos neste filtro</p>
          <p className="text-sm text-zinc-600 mt-1">Assim que os compradores enviarem comprovativos, aparecem aqui para analise.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] max-h-[34rem] overflow-y-auto thin-scroll">
          {orders.map((o) => (
            <button
              key={o.id}
              onClick={() => void openDetail(o.id)}
              className="w-full flex items-center gap-3 p-4 border-b border-white/5 last:border-0 text-left hover:bg-white/[0.03] transition-colors"
            >
              <span className="text-xs text-zinc-600 font-mono w-14 shrink-0">#{o.number}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white font-medium truncate">
                  {o.productTitle}
                  {adminView && o.sellerName ? <span className="text-zinc-600"> &middot; {o.sellerName}</span> : null}
                </p>
                <p className="text-xs text-zinc-500 truncate">{o.buyerName} &middot; {o.buyerEmail}</p>
              </div>
              <span className="text-sm text-white font-semibold font-manrope whitespace-nowrap">{kz(o.totalKz)}</span>
              {verdictBadge(o.aiVerdict)}
              <StatusBadge status={o.status} />
              <span className="text-xs text-zinc-600 whitespace-nowrap hidden sm:block">{fmtDate(o.createdAt)}</span>
            </button>
          ))}
        </div>
      )}

      <Dialog open={Boolean(detail)} onOpenChange={(v) => !v && setDetail(null)}>
        <DialogContent className="bg-black border-white/10 text-white max-w-xl max-h-[88vh] overflow-y-auto thin-scroll">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle className="font-manrope flex items-center gap-3">
                  Encomenda #{detail.number} <StatusBadge status={detail.status} />
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-3 text-zinc-300">
                  <div><p className="text-zinc-600 text-xs">Produto</p>{detail.productTitle ?? ''}</div>
                  <div><p className="text-zinc-600 text-xs">Total</p><span className="font-bold text-white font-manrope">{kz(detail.totalKz)}</span></div>
                  <div><p className="text-zinc-600 text-xs">Comprador</p>{detail.buyerName}</div>
                  <div><p className="text-zinc-600 text-xs">Email / Telefone</p>{detail.buyerEmail} {detail.buyerPhone ? ` / ${detail.buyerPhone}` : ''}</div>
                  <div><p className="text-zinc-600 text-xs">Metodo</p>{providerLabel(detail.provider)}</div>
                  <div><p className="text-zinc-600 text-xs">Pagamento</p>Ent. {detail.entity} / Ref. {detail.reference}</div>
                  {/* Nome do vendedor oculto no painel do produtor — so a
                      administracao ve a que loja cada encomenda pertence. */}
                  {adminView && detail.sellerName && (
                    <div className="col-span-2"><p className="text-zinc-600 text-xs">Vendedor</p>{detail.sellerName}{detail.sellerEmail ? ` (${detail.sellerEmail})` : ''}</div>
                  )}
                </div>

                {detail.proofUrl && detail.proofUrl.startsWith('data:image') && (
                  <AiAnalysisPanel order={detail} onChanged={() => void openDetail(detail.id)} />
                )}

                {detail.proofUrl && (
                  <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
                    <p className="text-xs uppercase tracking-widest text-zinc-500 mb-2 font-manrope">
                      Comprovativo {detail.proofName ? `(${detail.proofName})` : ''}
                    </p>
                    {detail.proofUrl.startsWith('data:image') ? (
                      <img src={detail.proofUrl} alt="Comprovativo de pagamento" className="max-h-72 rounded-lg border border-white/10" />
                    ) : (
                      <a href={detail.proofUrl} target="_blank" rel="noopener noreferrer" className="text-[#ef233c] underline underline-offset-4 text-sm">
                        Abrir comprovativo (PDF)
                      </a>
                    )}
                  </div>
                )}

                {detail.rejectReason && (
                  <div className="rounded-lg border border-red-900 bg-red-950/40 p-3 text-red-200 text-xs">
                    Motivo da recusa: {detail.rejectReason}
                  </div>
                )}

                {(detail.status === 'PROOF_SENT' || detail.status === 'PENDING' || detail.status === 'REJECTED') && (
                  <div className="space-y-2 pt-2 border-t border-white/10">
                    <Input
                      className="bg-white/5 border-white/10"
                      placeholder="Motivo (apenas ao recusar)"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                    />
                    <div className="flex gap-2">
                      <Button className="flex-1 bg-[#ef233c] hover:bg-red-700 text-white" disabled={acting} onClick={() => void act('approve')}>
                        <Check className="w-4 h-4 mr-1" /> Aprovar venda
                      </Button>
                      <Button className="flex-1 border border-white/15 bg-white/5 hover:bg-white/10 text-zinc-300" disabled={acting} onClick={() => void act('reject')}>
                        <X className="w-4 h-4 mr-1" /> Recusar
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

/* ================= Clientes ================= */

export function CustomersSection({ adminView = false }: { adminView?: boolean }) {
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    apiGet<{ customers: Customer[] }>(adminView ? '/api/customers?scope=all' : '/api/customers')
      .then((d) => setCustomers(d.customers))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [adminView])

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold font-manrope text-white">Clientes</h2>
        <p className="text-sm text-zinc-500">
          {adminView
            ? 'Compradores de todas as lojas da plataforma, agregados por email e ordenados por valor gasto.'
            : 'Compradores agregados por email, ordenados por valor gasto.'}
        </p>
      </div>
      {loading ? (
        <p className="text-sm text-zinc-500">A carregar clientes...</p>
      ) : customers.length === 0 ? (
        <p className="text-sm text-zinc-500 rounded-xl border border-dashed border-white/15 p-10 text-center">Ainda nao tens clientes.</p>
      ) : (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] max-h-[34rem] overflow-y-auto thin-scroll">
          {customers.map((c) => (
            <div key={c.email} className="flex items-center gap-3 p-4 border-b border-white/5 last:border-0">
              <div className="w-9 h-9 rounded-full bg-[#ef233c]/15 border border-[#ef233c]/30 flex items-center justify-center text-[#ef233c] font-bold text-sm font-manrope shrink-0">
                {c.name.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white font-medium truncate">{c.name}</p>
                <p className="text-xs text-zinc-500 truncate">{c.email} {c.phone ? ` / ${c.phone}` : ''}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-sm text-white font-semibold font-manrope">{kz(c.totalKz)}</p>
                <p className="text-[11px] text-zinc-600">{c.ordersCount} encomendas ({c.approvedCount} aprovadas)</p>
              </div>
              <span className="text-xs text-zinc-600 hidden md:block w-20 text-right">{fmtDate(c.lastOrderAt)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/* ================= Tracking ================= */

export function TrackingSection({ adminView = false }: { adminView?: boolean }) {
  const { toast } = useToast()
  const [integrations, setIntegrations] = useState<Integration[]>([])
  const [pixelId, setPixelId] = useState('')
  const [utmifyToken, setUtmifyToken] = useState('')
  const [utmifyActive, setUtmifyActive] = useState(true)
  const [orders, setOrders] = useState<OrderRow[]>([])

  useEffect(() => {
    if (adminView) {
      apiGet<{ integrations: Integration[] }>('/api/integrations?scope=all')
        .then((d) => setIntegrations(d.integrations))
        .catch(() => {})
      apiGet<{ orders: OrderRow[] }>('/api/orders?days=30&scope=all')
        .then((d) => setOrders(d.orders))
        .catch(() => {})
      return
    }
    apiGet<{ integrations: Integration[] }>('/api/integrations').then((d) => {
      setIntegrations(d.integrations)
      const px = d.integrations.find((i) => i.provider === 'META_PIXEL')
      setPixelId(px?.pixelId ?? '')
      const uf = d.integrations.find((i) => i.provider === 'UTMIFY')
      setUtmifyToken(uf?.accessToken ?? '')
      setUtmifyActive(uf?.active ?? true)
    })
    apiGet<{ orders: OrderRow[] }>('/api/orders?days=30')
      .then((d) => setOrders(d.orders))
      .catch(() => {})
  }, [adminView])

  async function saveTracking() {
    try {
      await apiSend('/api/integrations', 'PUT', {
        integrations: [
          { provider: 'META_PIXEL', pixelId, active: Boolean(pixelId) },
          { provider: 'UTMIFY', accessToken: utmifyToken, active: utmifyActive },
        ],
      })
      toast({ title: 'Dados de tracking guardados' })
    } catch (e) {
      toast({ title: 'Erro ao guardar', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    }
  }

  async function testPixel() {
    await apiSend('/api/integrations', 'POST', { provider: 'META_PIXEL' })
    toast({ title: 'Teste enviado', description: 'O teste envia um evento tecnico e nao altera pagamentos nem assinaturas.' })
  }

  const withUtm = orders.filter((o) => o.utmSource || o.utmMedium || o.utmCampaign)

  const sellerTracking = adminView
    ? ['META_PIXEL', 'UTMIFY'].map((provider) => ({
        provider,
        rows: integrations.filter((i) => i.provider === provider),
      }))
    : []

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold font-manrope text-white">Tracking</h2>
        <p className="text-sm text-zinc-500">Acompanha eventos e conversoes das tuas campanhas. Atribui vendas as campanhas, anuncios e origens de trafego atraves dos parametros UTM.</p>
      </div>

      {adminView ? (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 space-y-4">
          <h3 className="font-semibold font-manrope text-white flex items-center gap-2">
            <Radar className="w-4 h-4 text-[#ef233c]" /> Estado de pixels e trackers por vendedor
          </h3>
          {sellerTracking.every((g) => g.rows.length === 0) ? (
            <p className="text-sm text-zinc-500">Nenhum vendedor configurou pixels ou trackers ainda.</p>
          ) : (
            sellerTracking.map((group) =>
              group.rows.length === 0 ? null : (
                <div key={group.provider} className="space-y-2">
                  <p className="text-xs uppercase tracking-widest text-zinc-500 font-manrope">
                    {group.provider === 'META_PIXEL' ? 'Meta Pixel' : 'UTMify'}
                  </p>
                  {group.rows.map((i) => (
                    <div key={i.id} className="flex flex-wrap items-center gap-2 text-xs border border-white/5 rounded-lg p-3">
                      <span className="text-zinc-200 font-medium">{i.userName ?? i.userEmail ?? 'vendedor'}</span>
                      {group.provider === 'META_PIXEL' && i.pixelId ? (
                        <Badge variant="outline" className="border-white/15 text-zinc-400 text-[10px]">Pixel {i.pixelId}</Badge>
                      ) : null}
                      {group.provider === 'UTMIFY' ? (
                        <Badge variant="outline" className={i.active ? 'border-[#ef233c]/40 text-red-200 text-[10px]' : 'border-white/15 text-zinc-500 text-[10px]'}>
                          {i.active ? 'activo' : 'inactivo'}
                        </Badge>
                      ) : null}
                      <span className="text-zinc-600 ml-auto">tokens nunca expostos ao admin</span>
                    </div>
                  ))}
                </div>
              ),
            )
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 space-y-4">
              <h3 className="font-semibold font-manrope text-white flex items-center gap-2">
                <Radar className="w-4 h-4 text-[#ef233c]" /> Meta Pixel
              </h3>
              <div className="space-y-1.5">
                <Label>Pixel ID</Label>
                <Input className="bg-white/5 border-white/10" value={pixelId} onChange={(e) => setPixelId(e.target.value)} placeholder="Ex.: 1234567890" />
              </div>
              <p className="text-xs text-zinc-600">Configura o teu Pixel e acompanha as conversoes das tuas campanhas publicitarias. O pixel e injectado automaticamente nos teus checkouts.</p>
              <Button variant="outline" size="sm" className="border-white/10 bg-white/5 text-zinc-300" onClick={testPixel}>
                Enviar evento de teste
              </Button>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 space-y-4">
              <h3 className="font-semibold font-manrope text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#ef233c]" /> UTMify
              </h3>
              <div className="space-y-1.5">
                <Label>Token de API</Label>
                <Input type="password" className="bg-white/5 border-white/10" value={utmifyToken} onChange={(e) => setUtmifyToken(e.target.value)} placeholder="Token da conta UTMify" />
              </div>
              <div className="flex items-center justify-between">
                <Label>Integracao activa</Label>
                <Switch checked={utmifyActive} onCheckedChange={setUtmifyActive} />
              </div>
            </div>
          </div>

          <Button className="bg-[#ef233c] hover:bg-red-700 text-white" onClick={saveTracking}>
            Guardar dados de tracking
          </Button>
        </>
      )}

      <div className="rounded-xl border border-white/10 bg-white/[0.02]">
        <div className="p-4 border-b border-white/5">
          <h3 className="font-semibold font-manrope text-white">Atribuicao UTM das encomendas (30 dias)</h3>
          <p className="text-xs text-zinc-500 mt-1">{withUtm.length} de {orders.length} encomendas com origem identificada.</p>
        </div>
        <div className="max-h-72 overflow-y-auto thin-scroll">
          {orders.length === 0 ? (
            <p className="text-sm text-zinc-500 p-6">Sem encomendas no periodo.</p>
          ) : (
            orders.slice(0, 50).map((o) => (
              <div key={o.id} className="flex items-center gap-3 p-3 border-b border-white/5 last:border-0 text-xs">
                <span className="text-zinc-600 font-mono w-12">#{o.number}</span>
                <span className="text-zinc-300 truncate flex-1">
                  {o.productTitle}
                  {adminView && o.sellerName ? <span className="text-zinc-600"> — {o.sellerName}</span> : null}
                </span>
                {o.utmSource ? (
                  <div className="flex gap-1.5 flex-wrap justify-end">
                    <Badge variant="outline" className="border-white/15 text-zinc-400 text-[10px]">{o.utmSource}</Badge>
                    {o.utmMedium && <Badge variant="outline" className="border-white/15 text-zinc-400 text-[10px]">{o.utmMedium}</Badge>}
                    {o.utmCampaign && <Badge variant="outline" className="border-[#ef233c]/40 text-red-200 text-[10px]">{o.utmCampaign}</Badge>}
                  </div>
                ) : (
                  <span className="text-zinc-700">directo</span>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}

export { SalesSection }
