'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, Eye, Image as ImageIcon, Link2, Loader2, Package, Pencil, Plus, Trash2, UploadCloud } from 'lucide-react'
import { apiGet, apiSend, uploadFileChunked, type Bump, type Product } from '@/components/rivo/api'
import { CATEGORY_OPTIONS, PRODUCT_TYPE_OPTIONS, kz } from '@/lib/rivo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { checkoutUrl, ImageUploadField, normalizeDeliveryLink } from './producer-shared'

/* ================= Produtos ================= */

const emptyProductForm = {
  id: '',
  title: '',
  headline: '',
  category: 'Infoproduto',
  productType: 'EBOOK',
  description: '',
  priceKz: '',
  promoPriceKz: '',
  deliveryLink: '',
  coverUrl: null as string | null,
  bannerUrl: null as string | null,
  fileUrl: null as string | null,
  fileName: '' as string | null,
  checkoutHeadline: '',
  checkoutSubtext: '',
  paypayReference: '',
  ekwanzaReference: '',
  countdownEnabled: true,
  countdownMinutes: '15',
  countdownBgColor: '#ef233c',
  countdownTextColor: '#ffffff',
  exitOfferEnabled: false,
  exitOfferTitle: '',
  exitOfferText: '',
  socialProofEnabled: false,
  socialProofNames: '',
  showBumps: true,
  badgeText: '',
  guaranteeText: '',
  active: true,
}

const WIZARD_STEPS = ['Identidade', 'Precos', 'Imagens', 'Entrega', 'Checkout', 'Revisao'] as const

export function ProductsSection({ adminView = false }: { adminView?: boolean }) {
  const { toast } = useToast()
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [form, setForm] = useState({ ...emptyProductForm })
  const [step, setStep] = useState(1)
  const [saving, setSaving] = useState(false)
  const [uploadingPct, setUploadingPct] = useState<number | null>(null)

  async function load() {
    setLoading(true)
    try {
      const data = await apiGet<{ products: Product[] }>(adminView ? '/api/products?scope=all' : '/api/products')
      setProducts(data.products)
    } catch (e) {
      toast({ title: 'Erro ao carregar produtos', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()

  }, [])

  function openNew() {
    setForm({ ...emptyProductForm })
    setStep(1)
    setDialogOpen(true)
  }

  function openEdit(p: Product) {
    setForm({
      id: p.id,
      title: p.title,
      headline: p.headline ?? '',
      category: p.category,
      productType: p.productType,
      description: p.description ?? '',
      priceKz: String(p.priceKz),
      promoPriceKz: p.promoPriceKz ? String(p.promoPriceKz) : '',
      deliveryLink: p.deliveryLink ?? '',
      coverUrl: p.coverUrl,
      bannerUrl: p.bannerUrl,
      fileUrl: p.fileUrl ?? null,
      fileName: p.fileName ?? null,
      checkoutHeadline: p.checkoutHeadline ?? '',
      checkoutSubtext: p.checkoutSubtext ?? '',
      paypayReference: p.paypayReference ?? '',
      ekwanzaReference: p.ekwanzaReference ?? '',
      countdownEnabled: p.countdownEnabled ?? true,
      countdownMinutes: String(p.countdownMinutes ?? 15),
      countdownBgColor: p.countdownBgColor ?? '#ef233c',
      countdownTextColor: p.countdownTextColor ?? '#ffffff',
      exitOfferEnabled: p.exitOfferEnabled ?? false,
      exitOfferTitle: p.exitOfferTitle ?? '',
      exitOfferText: p.exitOfferText ?? '',
      socialProofEnabled: p.socialProofEnabled ?? false,
      socialProofNames: p.socialProofNames ?? '',
      showBumps: p.showBumps ?? true,
      badgeText: p.badgeText ?? '',
      guaranteeText: p.guaranteeText ?? '',
      active: p.active,
    })
    setStep(1)
    setDialogOpen(true)
  }

  async function handleProductFile(file: File) {
    if (file.size > 50 * 1024 * 1024) {
      toast({ title: 'O ficheiro nao pode exceder 50 MB', variant: 'destructive' })
      return
    }
    setUploadingPct(0)
    try {
      const res = await uploadFileChunked(file, 'PRODUCT_FILE', (pct) => setUploadingPct(pct))
      setForm((f) => ({ ...f, fileUrl: res.url, fileName: res.fileName }))
      toast({ title: 'Ficheiro carregado com seguranca.', description: 'Guardado de forma privada. O comprador so recebe acesso depois de aprovar o pagamento.' })
    } catch (e) {
      toast({ title: 'Nao foi possivel carregar o ficheiro', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setUploadingPct(null)
    }
  }

  async function save() {
    setSaving(true)
    try {
      const payload = {
        title: form.title,
        headline: form.headline,
        category: form.category,
        productType: form.productType,
        description: form.description,
        priceKz: Number(form.priceKz),
        promoPriceKz: form.promoPriceKz ? Number(form.promoPriceKz) : null,
        deliveryLink: normalizeDeliveryLink(form.deliveryLink),
        coverUrl: form.coverUrl,
        bannerUrl: form.bannerUrl,
        fileUrl: form.fileUrl,
        fileName: form.fileName,
        checkoutHeadline: form.checkoutHeadline,
        checkoutSubtext: form.checkoutSubtext,
        paypayReference: form.paypayReference,
        ekwanzaReference: form.ekwanzaReference,
        countdownEnabled: form.countdownEnabled,
        countdownMinutes: Number(form.countdownMinutes) || 15,
        countdownBgColor: form.countdownBgColor,
        countdownTextColor: form.countdownTextColor,
        exitOfferEnabled: form.exitOfferEnabled,
        exitOfferTitle: form.exitOfferTitle,
        exitOfferText: form.exitOfferText,
        socialProofEnabled: form.socialProofEnabled,
        socialProofNames: form.socialProofNames,
        showBumps: form.showBumps,
        badgeText: form.badgeText,
        guaranteeText: form.guaranteeText,
        active: form.active,
      }
      if (form.id) {
        await apiSend(`/api/products/${form.id}`, 'PATCH', payload)
        toast({ title: 'Produto actualizado' })
      } else {
        const res = await apiSend<{ ok: boolean; product: Product }>('/api/products', 'POST', payload)
        toast({ title: 'Produto publicado', description: `Link do checkout: ${checkoutUrl(res.product)}` })
      }
      setDialogOpen(false)
      await load()
    } catch (e) {
      toast({ title: 'Erro ao guardar', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  async function toggleActive(p: Product) {
    await apiSend(`/api/products/${p.id}`, 'PATCH', { active: !p.active })
    await load()
  }

  async function remove(p: Product) {
    try {
      await apiSend(`/api/products/${p.id}`, 'DELETE')
      toast({ title: 'Produto removido' })
      await load()
    } catch (e) {
      // Ex.: produto com encomendas no historico — o backend responde 409 com
      // uma mensagem amigavel (P2003); mostra-a em vez de falhar em silencio.
      toast({ title: 'Nao foi possivel eliminar o produto', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    }
  }

  function copyCheckoutLink(p: Product) {
    const url = checkoutUrl(p)
    void navigator.clipboard
      .writeText(url)
      .then(() => toast({ title: 'Link do checkout copiado.', description: url }))
      .catch(() => toast({ title: 'Nao foi possivel copiar o link.', variant: 'destructive' }))
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold font-manrope text-white">Produtos</h2>
          <p className="text-sm text-zinc-500">Gere os teus produtos digitais e respectivas ofertas.</p>
        </div>
        <Button className="bg-[#ef233c] hover:bg-red-700 text-white" onClick={openNew}>
          <Plus className="w-4 h-4 mr-1" /> Novo produto
        </Button>
      </div>

      {adminView ? (
        <p className="text-xs text-zinc-500">A ver todas as lojas da plataforma. O produto e criado em nome da tua conta de administrador.</p>
      ) : null}

      {loading ? (
        <p className="text-sm text-zinc-500">A carregar produtos...</p>
      ) : products.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 p-12 text-center">
          <Package className="w-10 h-10 text-zinc-700 mx-auto mb-3" />
          <p className="text-zinc-400 font-medium">Ainda nao tens produtos</p>
          <p className="text-sm text-zinc-600 mt-1 mb-5">Adiciona o teu primeiro produto e comeca a vender hoje.</p>
          <Button className="bg-[#ef233c] hover:bg-red-700 text-white" onClick={openNew}>
            Criar primeiro produto
          </Button>
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] max-h-[36rem] overflow-y-auto thin-scroll">
          {products.map((p) => (
            <div key={p.id} className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 border-b border-white/5 last:border-0">
              {p.coverUrl ? (

                <img src={p.coverUrl} alt={`Capa de ${p.title}`} className="w-14 h-14 rounded-lg object-cover border border-white/10" />
              ) : (
                <div className="w-14 h-14 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center">
                  <Package className="w-5 h-5 text-zinc-600" />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-semibold text-white font-manrope truncate">{p.title}</p>
                  {adminView && p.sellerName ? (
                    <Badge variant="outline" className="border-white/15 text-zinc-500 text-[10px]">{p.sellerName}</Badge>
                  ) : null}
                  <Badge variant="outline" className="border-white/15 text-zinc-400 text-[10px]">
                    {p.category}
                  </Badge>
                  {p.active ? (
                    <Badge className="bg-[#ef233c]/15 text-red-200 border border-[#ef233c]/40 text-[10px]">Activo</Badge>
                  ) : (
                    <Badge variant="outline" className="border-white/15 text-zinc-500 text-[10px]">Inactivo</Badge>
                  )}
                </div>
                <p className="text-sm text-zinc-400 mt-0.5">
                  {kz(p.promoPriceKz ?? p.priceKz)}
                  {p.promoPriceKz ? <span className="text-zinc-600 line-through ml-2">{kz(p.priceKz)}</span> : null}
                  <span className="text-zinc-600 ml-3">
                    {p._count?.orders ?? 0} encomendas &middot; {p._count?.bumps ?? 0} bumps
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Switch checked={p.active} onCheckedChange={() => void toggleActive(p)} aria-label="Activar produto" />
                <Button variant="ghost" size="icon" className="text-zinc-400 hover:text-white" onClick={() => window.open(checkoutUrl(p), '_blank')} aria-label="Abrir checkout">
                  <Eye className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="icon" className="text-zinc-400 hover:text-white" onClick={() => copyCheckoutLink(p)} aria-label="Copiar link do checkout">
                  <Link2 className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="icon" className="text-zinc-400 hover:text-white" onClick={() => openEdit(p)} aria-label="Editar produto">
                  <Pencil className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="icon" className="text-zinc-500 hover:text-red-400" onClick={() => void remove(p)} aria-label="Remover produto">
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="bg-black border-white/10 text-white max-w-3xl max-h-[88vh] overflow-y-auto thin-scroll">
          <DialogHeader>
            <DialogTitle className="font-manrope">{form.id ? 'Editar produto' : 'Novo produto'}</DialogTitle>
          </DialogHeader>

          {/* Progresso do assistente */}
          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto thin-scroll pb-1">
            {WIZARD_STEPS.map((label, i) => {
              const n = i + 1
              const done = n < step
              const current = n === step
              return (
                <div key={label} className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => done && setStep(n)}
                    className={`flex items-center gap-1.5 ${done ? 'cursor-pointer' : 'cursor-default'}`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold border ${
                        current
                          ? 'bg-[#ef233c] border-[#ef233c] text-white'
                          : done
                            ? 'bg-[#ef233c]/20 border-[#ef233c]/50 text-red-200'
                            : 'border-white/15 text-zinc-600'
                      }`}
                    >
                      {done ? <Check className="w-3 h-3" /> : n}
                    </span>
                    <span className={`text-[11px] whitespace-nowrap ${current ? 'text-white font-semibold' : done ? 'text-zinc-300' : 'text-zinc-600'}`}>
                      {label}
                    </span>
                  </button>
                  {n < WIZARD_STEPS.length && <span className="w-4 h-px bg-white/10" />}
                </div>
              )
            })}
          </div>

          <div className="min-h-[320px]">
            {step === 1 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Titulo *</Label>
                  <Input className="bg-white/5 border-white/10" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ex.: Curso de vendas pelo WhatsApp" />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Headline do catalogo (opcional)</Label>
                  <Input className="bg-white/5 border-white/10" value={form.headline} onChange={(e) => setForm({ ...form, headline: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label>Categoria</Label>
                  <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                    <SelectTrigger className="bg-white/5 border-white/10 text-white"><SelectValue /></SelectTrigger>
                    <SelectContent className="bg-black border-white/10 text-white">
                      {CATEGORY_OPTIONS.map((c) => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Tipo</Label>
                  <Select value={form.productType} onValueChange={(v) => setForm({ ...form, productType: v })}>
                    <SelectTrigger className="bg-white/5 border-white/10 text-white"><SelectValue /></SelectTrigger>
                    <SelectContent className="bg-black border-white/10 text-white">
                      {PRODUCT_TYPE_OPTIONS.map((t) => (
                        <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Descricao</Label>
                  <Textarea className="bg-white/5 border-white/10 min-h-24" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                </div>
                <div className="flex items-center justify-between sm:col-span-2">
                  <Label>Produto activo (visivel no catalogo)</Label>
                  <Switch checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} />
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Preco (Kz) *</Label>
                  <Input type="number" className="bg-white/5 border-white/10" value={form.priceKz} onChange={(e) => setForm({ ...form, priceKz: e.target.value })} placeholder="7500" />
                </div>
                <div className="space-y-1.5">
                  <Label>Preco promocional (Kz, opcional)</Label>
                  <Input type="number" className="bg-white/5 border-white/10" value={form.promoPriceKz} onChange={(e) => setForm({ ...form, promoPriceKz: e.target.value })} placeholder="5000" />
                  <p className="text-[11px] text-zinc-600">Se definido, o checkout usa este preco e mostra o antigo riscado.</p>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ImageUploadField
                  label="Capa do produto"
                  value={form.coverUrl}
                  onChange={(url) => setForm((f) => ({ ...f, coverUrl: url }))}
                  hint="Aparece no catalogo e no checkout"
                  maxMb={5}
                />
                <ImageUploadField
                  label="Banner do checkout"
                  value={form.bannerUrl}
                  onChange={(url) => setForm((f) => ({ ...f, bannerUrl: url }))}
                  hint="Aparece no topo do checkout deste produto"
                  maxMb={5}
                />
              </div>
            )}

            {step === 4 && (
              <div className="grid grid-cols-1 gap-4">
                <div className="space-y-1.5">
                  <Label>Ficheiro do produto (ebook PDF, ZIP, EPUB — ate 50 MB)</Label>
                  {uploadingPct !== null && (
                    <div className="rounded-lg border border-[#ef233c]/40 bg-[#ef233c]/[0.06] p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs text-zinc-300">
                        <span className="flex items-center gap-2">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ef233c]" /> A enviar de forma segura...
                        </span>
                        <span className="font-semibold text-white">{uploadingPct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div className="h-full bg-[#ef233c] transition-all duration-200" style={{ width: `${uploadingPct}%` }} />
                      </div>
                    </div>
                  )}
                  {uploadingPct === null && (form.fileUrl ? (
                    <div className="rounded-lg border border-white/10 bg-black/40 p-3 flex items-center justify-between">
                      <p className="text-sm text-zinc-300 truncate pr-3">{form.fileName ?? 'ficheiro carregado'}</p>
                      <div className="flex gap-1.5 shrink-0">
                        <label className="bg-white/5 border border-white/20 text-zinc-200 text-xs px-2 py-1 rounded cursor-pointer hover:bg-white/10">
                          Substituir
                          <input type="file" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleProductFile(f) }} />
                        </label>
                        <button
                          className="bg-white/5 border border-red-900 text-red-300 text-xs px-2 py-1 rounded hover:bg-white/10"
                          onClick={() => setForm((f) => ({ ...f, fileUrl: null, fileName: null }))}
                        >
                          Remover
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-white/20 p-6 cursor-pointer hover:border-[#ef233c] transition-colors text-center">
                      <UploadCloud className="w-6 h-6 text-[#ef233c]" />
                      <span className="text-sm text-zinc-400">Toca para carregar o ficheiro privado de entrega</span>
                      <input type="file" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleProductFile(f) }} />
                    </label>
                  ))}
                  <p className="text-[11px] text-zinc-600">Guardado de forma privada. O comprador so recebe acesso depois de aprovares o pagamento.</p>
                </div>
                <div className="space-y-1.5">
                  <Label>Ou ligacao externa de entrega (HTTPS, opcional)</Label>
                  <Input className="bg-white/5 border-white/10" value={form.deliveryLink} onChange={(e) => setForm({ ...form, deliveryLink: e.target.value })} placeholder="https://drive.google.com/..." />
                  <p className="text-[11px] text-zinc-600">Alternativa ao ficheiro: Google Drive, area de membros, etc. So e revelada apos aprovacao.</p>
                </div>
              </div>
            )}

            {step === 5 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Headline exclusiva do checkout (opcional)</Label>
                  <Input className="bg-white/5 border-white/10" value={form.checkoutHeadline} onChange={(e) => setForm({ ...form, checkoutHeadline: e.target.value })} placeholder="Ex.: Ultimas vagas com desconto" />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Frase de apoio no checkout (opcional)</Label>
                  <Input className="bg-white/5 border-white/10" value={form.checkoutSubtext} onChange={(e) => setForm({ ...form, checkoutSubtext: e.target.value })} placeholder="Ex.: Acesso imediato apos aprovacao do pagamento" />
                </div>
                <div className="rounded-lg border border-white/10 bg-white/[0.02] p-4 sm:col-span-2 space-y-3">
                  <div>
                    <Label>Pagamento por referencia</Label>
                    <p className="text-[11px] text-zinc-600 mt-0.5">
                      Entidades fixas da plataforma — PayPay <span className="text-white font-semibold">10116</span> · E-Kwanza{' '}
                      <span className="text-white font-semibold">525</span>. Define abaixo a referencia que o comprador vai pagar.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label>Referencia PayPay</Label>
                      <Input
                        className="bg-white/5 border-white/10"
                        value={form.paypayReference}
                        onChange={(e) => setForm({ ...form, paypayReference: e.target.value })}
                        placeholder="Ex.: 912345678"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Referencia E-Kwanza</Label>
                      <Input
                        className="bg-white/5 border-white/10"
                        value={form.ekwanzaReference}
                        onChange={(e) => setForm({ ...form, ekwanzaReference: e.target.value })}
                        placeholder="Ex.: 912345678"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-zinc-600">
                    Se deixares vazio, a RIVO gera uma referencia automatica por encomenda. O nome do titular nunca e mostrado ao comprador.
                  </p>
                </div>
                <div className="rounded-lg border border-white/10 bg-white/[0.02] p-4 sm:col-span-2 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label>Countdown no checkout</Label>
                      <p className="text-[11px] text-zinc-600">Aparece como faixa acima do checkout, fixa no topo, para criar urgencia.</p>
                    </div>
                    <Switch checked={form.countdownEnabled} onCheckedChange={(v) => setForm({ ...form, countdownEnabled: v })} />
                  </div>
                  {form.countdownEnabled && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1.5">
                          <Label>Duração (minutos)</Label>
                          <Input type="number" className="bg-white/5 border-white/10" value={form.countdownMinutes} onChange={(e) => setForm({ ...form, countdownMinutes: e.target.value })} />
                          <p className="text-[11px] text-zinc-600">3 a 180 minutos</p>
                        </div>
                        <div className="space-y-1.5">
                          <Label>Cor de fundo da faixa</Label>
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              aria-label="Cor de fundo da faixa do countdown"
                              className="h-10 w-14 cursor-pointer rounded-md border border-white/10 bg-transparent p-1"
                              value={form.countdownBgColor}
                              onChange={(e) => setForm({ ...form, countdownBgColor: e.target.value })}
                            />
                            <span className="font-mono text-xs uppercase text-zinc-400">{form.countdownBgColor}</span>
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <Label>Cor do texto da faixa</Label>
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              aria-label="Cor do texto da faixa do countdown"
                              className="h-10 w-14 cursor-pointer rounded-md border border-white/10 bg-transparent p-1"
                              value={form.countdownTextColor}
                              onChange={(e) => setForm({ ...form, countdownTextColor: e.target.value })}
                            />
                            <span className="font-mono text-xs uppercase text-zinc-400">{form.countdownTextColor}</span>
                          </div>
                        </div>
                      </div>
                      <div>
                        <p className="mb-1.5 text-[11px] text-zinc-600">Pré-visualização da faixa:</p>
                        <div className="rounded-md py-2.5 text-center text-sm font-semibold" style={{ backgroundColor: form.countdownBgColor, color: form.countdownTextColor }}>
                          A oferta expira em 14:59
                        </div>
                      </div>
                    </>
                  )}
                </div>
                <div className="rounded-lg border border-white/10 bg-white/[0.02] p-4 sm:col-span-2 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label>Pop-up de desconto ao sair</Label>
                      <p className="text-[11px] text-zinc-600 mt-0.5">
                        O pop-up automático de 50% foi removido. Liga apenas se quiseres mostrá-lo de novo quando o comprador tenta sair (desconto validado pelo servidor).
                      </p>
                    </div>
                    <Switch checked={form.exitOfferEnabled} onCheckedChange={(v) => setForm({ ...form, exitOfferEnabled: v })} />
                  </div>
                  {form.exitOfferEnabled && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label>Título do pop-up (opcional)</Label>
                        <Input className="bg-white/5 border-white/10" value={form.exitOfferTitle} onChange={(e) => setForm({ ...form, exitOfferTitle: e.target.value })} placeholder="Espera! Temos uma oferta para ti." />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Mensagem do pop-up (opcional)</Label>
                        <Input className="bg-white/5 border-white/10" value={form.exitOfferText} onChange={(e) => setForm({ ...form, exitOfferText: e.target.value })} placeholder="Antes de sair, aproveita 50% de desconto nesta compra." />
                      </div>
                    </div>
                  )}
                </div>
                <div className="rounded-lg border border-white/10 bg-white/[0.02] p-4 sm:col-span-2 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label>Notificações de compra (prova social)</Label>
                      <p className="text-[11px] text-zinc-600 mt-0.5">
                        Balões no canto inferior direito do checkout: “Alguém acabou de comprar” a cada 10 segundos.
                      </p>
                    </div>
                    <Switch checked={form.socialProofEnabled} onCheckedChange={(v) => setForm({ ...form, socialProofEnabled: v })} />
                  </div>
                  {form.socialProofEnabled && (
                    <div className="space-y-1.5">
                      <Label>Nomes das notificações (separados por vírgula, opcional)</Label>
                      <Textarea
                        className="min-h-[70px] bg-white/5 border-white/10"
                        value={form.socialProofNames}
                        onChange={(e) => setForm({ ...form, socialProofNames: e.target.value })}
                        placeholder="Ana Paula, Marcos Silva, Juliana Costa, Roberto M., Fernanda Souza…"
                      />
                      <p className="text-[11px] text-zinc-600">Vazio = lista padrão de 12 nomes. Máximo de 11 notificações por visita; cada balão desaparece após 5 segundos.</p>
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.02] p-4 sm:col-span-2">
                  <div>
                    <Label>Mostrar order bumps no checkout</Label>
                    <p className="text-[11px] text-zinc-600">As ofertas complementares ficam visiveis antes do pagamento.</p>
                  </div>
                  <Switch checked={form.showBumps} onCheckedChange={(v) => setForm({ ...form, showBumps: v })} />
                </div>
                <div className="space-y-1.5">
                  <Label>Texto do selo de confianca (opcional)</Label>
                  <Input className="bg-white/5 border-white/10" value={form.badgeText} onChange={(e) => setForm({ ...form, badgeText: e.target.value })} placeholder="Ex.: 7 dias de garantia incondicional" />
                </div>
                <div className="space-y-1.5">
                  <Label>Texto de garantia (opcional)</Label>
                  <Input className="bg-white/5 border-white/10" value={form.guaranteeText} onChange={(e) => setForm({ ...form, guaranteeText: e.target.value })} placeholder="Ex.: Suporte por WhatsApp durante 30 dias" />
                </div>
              </div>
            )}

            {step === 6 && (
              <div className="space-y-4">
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <p><span className="text-zinc-500 text-xs block">Titulo</span>{form.title || '-'}</p>
                  <p><span className="text-zinc-500 text-xs block">Preco</span>{kz(Number(form.priceKz) || 0)}{form.promoPriceKz ? <span className="text-zinc-600 line-through ml-2">{kz(Number(form.promoPriceKz))}</span> : null}</p>
                  <p><span className="text-zinc-500 text-xs block">Imagens</span>{form.coverUrl ? 'capa ok' : 'sem capa'} &middot; {form.bannerUrl ? 'banner ok' : 'sem banner'}</p>
                  <p><span className="text-zinc-500 text-xs block">Entrega</span>{form.fileUrl ? (form.fileName ?? 'ficheiro') : form.deliveryLink ? 'link externo' : 'nenhuma definida'}</p>
                  <p><span className="text-zinc-500 text-xs block">Checkout</span>{form.checkoutHeadline ? 'headline propria' : 'headline padrao'} &middot; countdown {form.countdownEnabled ? `${form.countdownMinutes} min` : 'desligado'} &middot; pop-up saida {form.exitOfferEnabled ? 'on' : 'off'} &middot; prova social {form.socialProofEnabled ? 'on' : 'off'} &middot; bumps {form.showBumps ? 'visiveis' : 'escondidos'}</p>
                  <p><span className="text-zinc-500 text-xs block">Pagamento</span>PayPay 10116{form.paypayReference ? ` · ref ${form.paypayReference}` : ' · ref auto'} / E-Kwanza 525{form.ekwanzaReference ? ` · ref ${form.ekwanzaReference}` : ' · ref auto'}</p>
                  <p><span className="text-zinc-500 text-xs block">Estado</span>{form.active ? 'activo no catalogo' : 'inactivo'}</p>
                </div>
                {form.id && (() => {
                  const current = products.find((p) => p.id === form.id)
                  return current ? (
                    <div className="rounded-xl border border-[#ef233c]/40 bg-[#ef233c]/[0.06] p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs uppercase tracking-widest text-zinc-500">Link do checkout</p>
                        <p className="text-sm text-white truncate font-mono">{checkoutUrl(current)}</p>
                      </div>
                      <div className="flex gap-1.5 shrink-0">
                        <Button size="sm" variant="outline" className="border-white/15 bg-white/5 text-zinc-200" onClick={() => window.open(checkoutUrl(current), '_blank')}>
                          <Eye className="w-3.5 h-3.5 mr-1" /> Abrir
                        </Button>
                        <Button size="sm" className="bg-[#ef233c] hover:bg-red-700 text-white" onClick={() => copyCheckoutLink(current)}>
                          <Link2 className="w-3.5 h-3.5 mr-1" /> Copiar
                        </Button>
                      </div>
                    </div>
                  ) : null
                })()}
                {!form.id && (
                  <p className="text-xs text-zinc-500">Ao publicar, a RIVO gera automaticamente um link curto e bonito (ex.: /p/2QnFf8T5) para partilhares em campanhas.</p>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/10">
            <Button variant="outline" className="border-white/15 bg-white/5 text-zinc-300" disabled={step === 1} onClick={() => setStep((s) => Math.max(1, s - 1))}>
              Voltar
            </Button>
            {step < WIZARD_STEPS.length ? (
              <Button
                className="bg-[#ef233c] hover:bg-red-700 text-white"
                onClick={() => {
                  if (step === 1 && form.title.trim().length < 3) {
                    toast({ title: 'Define o titulo do produto (minimo 3 caracteres)', variant: 'destructive' })
                    return
                  }
                  if (step === 2 && (!Number(form.priceKz) || Number(form.priceKz) <= 0)) {
                    toast({ title: 'Define um preco maior que zero', variant: 'destructive' })
                    return
                  }
                  if (step === 4 && form.deliveryLink.trim() && !normalizeDeliveryLink(form.deliveryLink)) {
                    toast({ title: 'Link de entrega invalido', description: 'Usa um endereco real, ex.: https://drive.google.com/file/...', variant: 'destructive' })
                    return
                  }
                  setStep((s) => Math.min(WIZARD_STEPS.length, s + 1))
                }}
              >
                Continuar
              </Button>
            ) : (
              <Button className="bg-[#ef233c] hover:bg-red-700 text-white" disabled={saving} onClick={save}>
                {saving ? 'A guardar...' : form.id ? 'Guardar alteracoes' : 'Publicar produto'}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/* ================= Order Bumps ================= */

export function BumpsSection({ adminView = false }: { adminView?: boolean }) {
  const { toast } = useToast()
  const [products, setProducts] = useState<Product[]>([])
  const [productId, setProductId] = useState('')
  const [bumps, setBumps] = useState<Bump[]>([])
  const [dialogOpen, setDialogOpen] = useState(false)
  const [form, setForm] = useState({ id: '', title: '', description: '', priceKz: '', imageUrl: null as string | null })

  useEffect(() => {
    apiGet<{ products: Product[] }>(adminView ? '/api/products?scope=all' : '/api/products')
      .then((d) => {
        setProducts(d.products)
        if (d.products.length > 0 && !productId) setProductId(d.products[0].id)
      })
      .catch(() => {})

  }, [adminView])

  const loadBumps = useCallback(async () => {
    if (!productId) return
    const data = await apiGet<{ bumps: Bump[] }>(`/api/bumps?productId=${productId}`)
    setBumps(data.bumps)
  }, [productId])

  useEffect(() => {
    const t = setTimeout(() => void loadBumps(), 0)
    return () => clearTimeout(t)
  }, [loadBumps])

  async function save() {
    try {
      const payload = {
        productId,
        title: form.title,
        description: form.description,
        imageUrl: form.imageUrl,
        priceKz: Number(form.priceKz),
        active: true,
      }
      if (form.id)
        await apiSend(`/api/bumps/${form.id}`, 'PATCH', {
          title: payload.title,
          description: payload.description,
          imageUrl: payload.imageUrl,
          priceKz: payload.priceKz,
        })
      else await apiSend('/api/bumps', 'POST', payload)
      toast({ title: form.id ? 'Order bump actualizado' : 'Order bump criado' })
      setDialogOpen(false)
      await loadBumps()
    } catch (e) {
      toast({ title: 'Erro', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    }
  }

  async function toggle(b: Bump) {
    await apiSend(`/api/bumps/${b.id}`, 'PATCH', { active: !b.active })
    await loadBumps()
  }

  async function remove(b: Bump) {
    await apiSend(`/api/bumps/${b.id}`, 'DELETE')
    await loadBumps()
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold font-manrope text-white">Order Bumps</h2>
          <p className="text-sm text-zinc-500">Adiciona ofertas complementares ao checkout e aumenta o valor das tuas encomendas.</p>
        </div>
        <Button
          className="bg-[#ef233c] hover:bg-red-700 text-white"
          disabled={!productId}
          onClick={() => {
            setForm({ id: '', title: '', description: '', priceKz: '', imageUrl: null })
            setDialogOpen(true)
          }}
        >
          <Plus className="w-4 h-4 mr-1" /> Novo bump
        </Button>
      </div>

      {products.length === 0 ? (
        <p className="text-sm text-zinc-500 rounded-xl border border-dashed border-white/15 p-10 text-center">Cria primeiro um produto para poderes adicionar order bumps.</p>
      ) : (
        <>
          <Select value={productId} onValueChange={setProductId}>
            <SelectTrigger className="w-full sm:w-96 bg-white/5 border-white/10 text-white"><SelectValue placeholder="Escolhe o produto" /></SelectTrigger>
            <SelectContent className="bg-black border-white/10 text-white">
              {products.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.title}
                  {adminView && p.sellerName ? ` — ${p.sellerName}` : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {bumps.length === 0 ? (
            <p className="text-sm text-zinc-500 rounded-xl border border-dashed border-white/15 p-10 text-center">
              Sem order bumps neste produto. Ofertas complementares aparecem no checkout como &quot;Aproveite e adicione&quot;.
            </p>
          ) : (
            <div className="rounded-xl border border-white/10 bg-white/[0.02] max-h-[30rem] overflow-y-auto thin-scroll">
              {bumps.map((b) => (
                <div key={b.id} className="flex items-center gap-3 p-4 border-b border-white/5 last:border-0">
                  {b.imageUrl ? (
                    <img src={b.imageUrl} alt={`Imagem de ${b.title}`} className="size-11 shrink-0 rounded-lg border border-white/10 object-cover" />
                  ) : (
                    <div className="grid size-11 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/5">
                      <ImageIcon className="w-4 h-4 text-zinc-600" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-white font-medium truncate">{b.title}</p>
                    {b.description && <p className="text-xs text-zinc-500 truncate">{b.description}</p>}
                  </div>
                  <span className="text-sm font-semibold text-[#ef233c] font-manrope whitespace-nowrap">{kz(b.priceKz)}</span>
                  <Switch checked={b.active} onCheckedChange={() => void toggle(b)} aria-label="Activar bump" />
                  <Button variant="ghost" size="icon" className="text-zinc-400 hover:text-white" onClick={() => { setForm({ id: b.id, title: b.title, description: b.description ?? '', priceKz: String(b.priceKz), imageUrl: b.imageUrl ?? null }); setDialogOpen(true) }} aria-label="Editar bump">
                    <Pencil className="w-4 h-4" />
                  </Button>
                  <Button variant="ghost" size="icon" className="text-zinc-500 hover:text-red-400" onClick={() => void remove(b)} aria-label="Remover bump">
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="bg-black border-white/10 text-white max-w-md">
          <DialogHeader>
            <DialogTitle className="font-manrope">{form.id ? 'Editar order bump' : 'Novo order bump'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Titulo *</Label>
              <Input className="bg-white/5 border-white/10" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ex.: Pack de templates" />
            </div>
            <div className="space-y-1.5">
              <Label>Descricao</Label>
              <Textarea className="bg-white/5 border-white/10 min-h-16" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <ImageUploadField
              label="Imagem do bump (opcional)"
              value={form.imageUrl}
              onChange={(url) => setForm((f) => ({ ...f, imageUrl: url }))}
              hint="Aparece no checkout ao lado da oferta — JPG/PNG/WEBP ate 5 MB"
              maxMb={5}
            />
            <div className="space-y-1.5">
              <Label>Preco (Kz) *</Label>
              <Input type="number" className="bg-white/5 border-white/10" value={form.priceKz} onChange={(e) => setForm({ ...form, priceKz: e.target.value })} placeholder="2500" />
            </div>
            <Button className="w-full bg-[#ef233c] hover:bg-red-700 text-white" onClick={save}>
              {form.id ? 'Guardar' : 'Criar order bump'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
