"use client";

// ============ RIVO — Página pós-compra (estado da encomenda + ofertas) ============

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileQuestion,
  GraduationCap,
  Loader2,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  api,
  formatKz,
  fmtDateTime,
  goBackSmart,
  navigate,
  ORDER_STATUS_LABEL,
} from "@/lib/client";
import { paymentLabel } from "@/lib/payment-catalog";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";

// ============ Constantes e tipos ============

const STATUS_BADGE_CLASS: Record<string, string> = {
  AWAITING_PAYMENT: "border-amber-500/40 bg-amber-500/10 text-amber-400",
  IN_REVIEW: "border-amber-500/40 bg-amber-500/10 text-amber-400",
  PAID: "border-primary/40 bg-primary/10 text-primary",
  REJECTED: "border-destructive/40 bg-destructive/10 text-destructive",
};

// Resposta do GET /api/orders/status
interface OrderStatusInfo {
  orderNumber: string;
  status: string;
  total: number;
  paymentMethod: string;
  reference: string | null;
  entity: string | null;
  instructions: string | null;
  createdAt: string;
  paidAt: string | null;
  productName: string;
  accessType: string;
  fileUrl: string | null;
  deliveryNote: string | null;
  productSlug: string;
}

interface PostPurchaseOffer {
  id: string;
  kind: string;
  title: string;
  description: string;
  price: number;
}

interface AcceptedOffer {
  offer: PostPurchaseOffer;
  orderNumber: string;
  reference: string;
  entity: string;
}

type Stage = "loading" | "notFound" | "ready";

export function SuccessView(props: { order?: string }) {
  const orderNumber = props.order;
  const { toast } = useToast();

  const [stage, setStage] = useState<Stage>(orderNumber ? "loading" : "notFound");
  const [notFoundMessage, setNotFoundMessage] = useState(
    orderNumber ? "Encomenda não encontrada." : "Não foi possível identificar a encomenda."
  );
  const [order, setOrder] = useState<OrderStatusInfo | null>(null);
  const [offers, setOffers] = useState<{ upsell: PostPurchaseOffer | null; downsell: PostPurchaseOffer | null }>({
    upsell: null,
    downsell: null,
  });
  const [showPayHelp, setShowPayHelp] = useState(false);

  // Ofertas pós-compra
  const [offerStage, setOfferStage] = useState<"idle" | "downsell" | "accepted">("idle");
  const [accepted, setAccepted] = useState<AcceptedOffer | null>(null);
  const [accepting, setAccepting] = useState(false);

  // ---- Carregamento inicial ----
  useEffect(() => {
    if (!orderNumber) return; // sem order → renderiza o estado "não encontrado" diretamente
    let cancelled = false;

    (async () => {
      try {
        const res = await api<{
          order: OrderStatusInfo;
          offers: { upsell: PostPurchaseOffer | null; downsell: PostPurchaseOffer | null };
        }>(`/api/orders/status?orderNumber=${encodeURIComponent(orderNumber)}`);
        if (cancelled) return;
        setOrder(res.order);
        setOffers(res.offers ?? { upsell: null, downsell: null });
        setStage("ready");
      } catch (error) {
        if (cancelled) return;
        setNotFoundMessage(error instanceof Error ? error.message : "Encomenda não encontrada.");
        setStage("notFound");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [orderNumber]);

  // ---- Polling enquanto aguarda pagamento ou análise ----
  const needsPolling =
    stage === "ready" &&
    order !== null &&
    (order.status === "AWAITING_PAYMENT" || order.status === "IN_REVIEW");

  useEffect(() => {
    if (!orderNumber || !needsPolling || !order) return;
    let cancelled = false;

    const check = async () => {
      try {
        const res = await api<{
          order: OrderStatusInfo;
          offers: { upsell: PostPurchaseOffer | null; downsell: PostPurchaseOffer | null };
        }>(`/api/orders/status?orderNumber=${encodeURIComponent(orderNumber)}`);
        if (cancelled) return;
        if (res.order.status !== order.status) {
          setOrder(res.order);
          setOffers(res.offers ?? { upsell: null, downsell: null });
          if (res.order.status === "PAID") {
            toast({
              title: "Pagamento confirmado",
              description: "A tua compra foi processada com sucesso.",
            });
          }
        }
      } catch {
        // erro transitório: tenta novamente no próximo ciclo
      }
    };

    const timer = window.setInterval(check, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [orderNumber, needsPolling, order, toast]);

  // ---- Aceitar oferta (upsell ou downsell) ----
  async function acceptOffer(offer: PostPurchaseOffer) {
    if (!order || accepting) return;
    setAccepting(true);
    try {
      const res = await api<{
        order: { orderNumber: string; reference: string; entity: string };
      }>("/api/orders/upsell", {
        method: "POST",
        body: JSON.stringify({ orderNumber: order.orderNumber, offerId: offer.id }),
      });
      setAccepted({
        offer,
        orderNumber: res.order.orderNumber,
        reference: res.order.reference,
        entity: res.order.entity,
      });
      setOfferStage("accepted");
      setOffers((prev) => ({ ...prev, upsell: null, downsell: null }));
      toast({
        title: "Oferta adicionada",
        description: `Referência ${res.order.reference} gerada para ${offer.title}.`,
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Não foi possível adicionar a oferta",
        description: error instanceof Error ? error.message : "Tenta novamente.",
      });
    } finally {
      setAccepting(false);
    }
  }

  // ---- Render ----
  const methodLabel = order ? paymentLabel(order.paymentMethod) : "";
  const activeOffer =
    offerStage === "accepted"
      ? null
      : offerStage === "downsell"
        ? offers.downsell
        : offers.upsell;

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-lg flex-col px-4 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))] sm:pt-12 sm:pb-[max(3rem,env(safe-area-inset-bottom))]">
      <img src="/rivo-logo.svg" alt="RIVO" className="mx-auto h-7 w-auto" />

      <main className="mt-8 flex flex-1 flex-col justify-center gap-3">
        {/* ---------- Carregamento ---------- */}
        {orderNumber && stage === "loading" && (
          <div className="space-y-3">
            <Skeleton className="mx-auto h-6 w-36" />
            <Skeleton className="h-72 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-md" />
          </div>
        )}

        {/* ---------- Encomenda não encontrada ---------- */}
        {!orderNumber || stage === "notFound" ? (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
          >
            <Card className="text-center">
              <CardContent className="space-y-4 py-10">
                <FileQuestion className="mx-auto size-12 text-muted-foreground" />
                <h1 className="font-display text-xl font-bold">Encomenda não encontrada</h1>
                <p className="text-sm text-muted-foreground">
                  {orderNumber
                    ? notFoundMessage
                    : "Não foi possível identificar a encomenda."}
                </p>
                <Button onClick={goBackSmart}>Voltar</Button>
              </CardContent>
            </Card>
          </motion.div>
        ) : null}

        {/* ---------- Estado da encomenda ---------- */}
        {orderNumber && stage === "ready" && order && (
          <motion.div
            className="space-y-3"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
          >
            <Card>
              <CardContent className="space-y-4 text-center">
                {/* Badge do estado */}
                <Badge className={STATUS_BADGE_CLASS[order.status] ?? ""}>
                  {order.status === "IN_REVIEW" ? (
                    <Loader2 className="size-3 animate-spin" />
                  ) : order.status === "AWAITING_PAYMENT" ? (
                    <Clock className="size-3" />
                  ) : null}
                  {ORDER_STATUS_LABEL[order.status] ?? order.status}
                </Badge>

                {/* PAGO */}
                {order.status === "PAID" && (
                  <>
                    <CheckCircle2 className="mx-auto size-12 text-primary" />
                    <h1 className="font-display text-2xl font-bold">Pagamento confirmado!</h1>
                    <p className="text-sm text-muted-foreground">
                      A tua compra foi processada com sucesso.
                    </p>
                    <dl className="w-full space-y-2 rounded-lg border border-border p-4 text-left text-sm">
                      <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                        <dt className="text-xs text-muted-foreground sm:text-sm">Produto</dt>
                        <dd className="min-w-0 break-words text-left font-medium sm:text-right">
                          {order.productName}
                        </dd>
                      </div>
                      <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                        <dt className="text-xs text-muted-foreground sm:text-sm">Encomenda</dt>
                        <dd className="min-w-0 break-words text-left font-medium sm:text-right">
                          {order.orderNumber}
                        </dd>
                      </div>
                      <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                        <dt className="text-xs text-muted-foreground sm:text-sm">Total pago</dt>
                        <dd className="min-w-0 break-words text-left font-semibold text-primary sm:text-right">
                          {formatKz(order.total)} Kz
                        </dd>
                      </div>
                      <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                        <dt className="text-xs text-muted-foreground sm:text-sm">Data</dt>
                        <dd className="min-w-0 break-words text-left font-medium sm:text-right">
                          {fmtDateTime(order.paidAt)}
                        </dd>
                      </div>
                      <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                        <dt className="text-xs text-muted-foreground sm:text-sm">Método</dt>
                        <dd className="min-w-0 break-words text-left font-medium sm:text-right">
                          {methodLabel}
                        </dd>
                      </div>
                    </dl>

                    {order.accessType === "DOWNLOAD" && order.fileUrl && (
                      <Button asChild size="lg" className="h-12 w-full text-base">
                        <a href={order.fileUrl} download>
                          <Download className="size-4" />
                          Descarregar produto
                        </a>
                      </Button>
                    )}
                    {order.accessType === "MEMBERS" && (
                      <Button
                        size="lg"
                        className="h-12 w-full text-base"
                        onClick={() =>
                          navigate({ view: "members", productId: order.productSlug })
                        }
                      >
                        <GraduationCap className="size-4" />
                        Abrir área de membros
                      </Button>
                    )}
                    {order.deliveryNote && (
                      <div className="w-full rounded-lg bg-secondary p-3 text-left text-sm text-muted-foreground">
                        {order.deliveryNote}
                      </div>
                    )}
                  </>
                )}

                {/* AGUARDA PAGAMENTO */}
                {order.status === "AWAITING_PAYMENT" && (
                  <>
                    <Clock className="mx-auto size-12 text-amber-400" />
                    <h1 className="font-display text-2xl font-bold">Aguarda pagamento</h1>
                    <p className="text-sm text-muted-foreground">
                      A tua encomenda foi registada. Faz o pagamento por referência e envia o
                      comprovativo para o vendedor confirmar.
                    </p>
                    <div className="w-full space-y-2 rounded-lg bg-secondary p-4">
                      {/* Entidade acima da referência */}
                      {order.entity ? (
                        <div>
                          <p className="text-xs uppercase tracking-wider text-muted-foreground">
                            Entidade
                          </p>
                          <p className="font-display text-xl font-bold tracking-[0.18em]">
                            {order.entity}
                          </p>
                        </div>
                      ) : null}
                      <div>
                        <p className="text-xs uppercase tracking-wider text-muted-foreground">
                          Referência
                        </p>
                        <p className="font-display text-2xl font-bold tracking-[0.25em] text-primary">
                          {order.reference ?? "N/A"}
                        </p>
                      </div>
                      <p className="pt-1 text-sm">
                        Valor: <span className="font-bold">{formatKz(order.total)} Kz</span>
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      className="h-11 w-full"
                      onClick={() => setShowPayHelp((value) => !value)}
                      aria-expanded={showPayHelp}
                    >
                      {showPayHelp ? "Esconder instruções" : "Como pagar?"}
                    </Button>
                    {showPayHelp && (
                      <div className="w-full space-y-1.5 rounded-lg border border-border p-3 text-left text-sm text-muted-foreground">
                        <p>1. Abre a app {methodLabel}.</p>
                        <p>2. Escolhe a opção «Pagar por Referência».</p>
                        <p>
                          3. Insere{order.entity ? ` a entidade ${order.entity},` : ""} a referência{" "}
                          {order.reference ?? "N/A"} e o valor de {formatKz(order.total)} Kz.
                        </p>
                        <p>4. Envia o comprovativo ao vendedor.</p>
                      </div>
                    )}
                  </>
                )}

                {/* EM ANÁLISE */}
                {order.status === "IN_REVIEW" && (
                  <>
                    <Loader2 className="mx-auto size-12 animate-spin text-amber-400" />
                    <h1 className="font-display text-2xl font-bold">Em análise</h1>
                    <p className="text-sm text-muted-foreground">
                      Recebemos o teu comprovativo e está a ser verificado.
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Esta página atualiza automaticamente.
                    </p>
                  </>
                )}

                {/* REJEITADO */}
                {order.status === "REJECTED" && (
                  <>
                    <XCircle className="mx-auto size-12 text-destructive" />
                    <h1 className="font-display text-2xl font-bold">Pagamento rejeitado</h1>
                    <p className="text-sm text-muted-foreground">
                      O comprovativo não foi aceite. Contacta o vendedor e tenta novamente.
                    </p>
                  </>
                )}
              </CardContent>
            </Card>

            {/* ---------- Oferta aceita: dados de pagamento ---------- */}
            {offerStage === "accepted" && accepted ? (
              <Card className="border-primary/40">
                <CardContent className="space-y-3 text-center">
                  <Badge className="border-primary/40 bg-primary/10 text-primary">
                    <Sparkles className="size-3" />
                    Oferta adicionada
                  </Badge>
                  <h2 className="font-display text-lg font-bold">{accepted.offer.title}</h2>
                  <p className="text-sm text-muted-foreground">
                    Faz o pagamento para receber o teu extra:
                  </p>
                  <div className="w-full space-y-1.5 rounded-lg bg-secondary p-4">
                    <div>
                      <p className="text-xs uppercase tracking-wider text-muted-foreground">
                        Entidade
                      </p>
                      <p className="font-display text-lg font-bold tracking-[0.18em]">
                        {accepted.entity}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-wider text-muted-foreground">
                        Referência
                      </p>
                      <div className="flex items-center justify-center gap-2">
                        <p className="font-display text-xl font-bold tracking-[0.25em] text-primary">
                          {accepted.reference}
                        </p>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-11"
                          aria-label="Copiar referência da oferta"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(accepted.reference);
                              toast({ title: "Referência copiada" });
                            } catch {
                              // ignora
                            }
                          }}
                        >
                          <Copy className="size-4" />
                        </Button>
                      </div>
                    </div>
                    <p className="text-sm">
                      Valor: <span className="font-bold">{formatKz(accepted.offer.price)} Kz</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Encomenda {accepted.orderNumber}
                    </p>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {/* ---------- Upsell / Downsell pós-compra ---------- */}
            {order.status === "PAID" && activeOffer ? (
              <Card className="border-primary/40 bg-primary/5">
                <CardContent className="space-y-3">
                  <Badge className="border-primary/40 bg-primary/10 text-primary">
                    <Sparkles className="size-3" />
                    Oferta especial, só agora
                  </Badge>
                  <div>
                    <h2 className="font-display text-lg font-bold">{activeOffer.title}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">{activeOffer.description}</p>
                  </div>
                  <p className="font-display text-2xl font-bold text-primary">
                    {formatKz(activeOffer.price)} Kz
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Button
                      disabled={accepting}
                      onClick={() => void acceptOffer(activeOffer)}
                      className="h-11"
                    >
                      {accepting ? <Loader2 className="size-4 animate-spin" /> : null}
                      Quero adicionar
                    </Button>
                    <Button
                      variant="outline"
                      className="h-11"
                      onClick={() => setOfferStage("downsell")}
                    >
                      Não, obrigado
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            <Separator className="my-2" />

            <Button
              variant="ghost"
              className="h-11 w-full"
              onClick={goBackSmart}
            >
              Voltar
            </Button>
          </motion.div>
        )}
      </main>
    </div>
  );
}
