"use client";

// ============ RIVO — Checkout público ============
// Estrutura 1:1 do checkout KuboPay (cartão único, barra «Pagamento por referência»,
// dados do cliente, order bumps multi-seleção, entidade + referência, «Como pagar»,
// comprovativo com data) com a identidade Aurora da RIVO: canvas #07080a, acentos
// quentes (crimson -> coral -> amber), GeistMono para entidades/referências.

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  Check,
  Clock,
  Copy,
  FileQuestion,
  FileText,
  Flame,
  Loader2,
  Lock,
  Upload,
  Wallet,
  XCircle,
} from "lucide-react";
import { api, compressImage, formatKz, goBackSmart, navigate, paymentLabel, setAuthedCache } from "@/lib/client";
import { PAYMENT_METHOD_ICONS, paymentEntityName } from "@/lib/payment-catalog";
import {
  parseCheckoutConfig,
  type CheckoutConfig,
  type CheckoutCustomField,
  type CheckoutData,
  type CheckoutOrderCreated,
} from "@/lib/types";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// ============ Constantes e helpers ============

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PROOF_BYTES = 10 * 1024 * 1024; // 10MB (print ou PDF, como no KuboPay)
const DEFAULT_CHECKOUT_COLOR = "#ff6b4a";
const ACTION_COLOR = "#ffb347"; // amber RIVO: área do comprovativo
const ACTION_FG = "#231303";

interface UtmParams {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
}

// O backend devolve sellerName no payload do checkout; o tipo partilhado não o declara.
interface CheckoutDataView extends CheckoutData {
  sellerName?: string;
}

// Resposta do GET /api/orders/status
interface OrderStatusPayload {
  order: {
    orderNumber: string;
    status: string;
    total: number;
    paymentMethod: string;
    reference: string | null;
    createdAt: string;
    paidAt: string | null;
    productName: string;
    accessType: string;
    fileUrl: string | null;
    deliveryNote: string | null;
    productSlug: string;
  };
}

type FbqFn = (...args: unknown[]) => void;

interface FbqQueue {
  queue: unknown[];
  callMethod?: FbqFn;
  loaded?: boolean;
  version?: string;
}

function orderKey(slug: string) {
  return `rivo:checkout-order:${slug}`;
}

function readUtmParams(): UtmParams {
  if (typeof window === "undefined") return {};
  const params = new URLSearchParams(window.location.search);
  const get = (key: string) => params.get(key) || undefined;
  return {
    utmSource: get("utm_source"),
    utmMedium: get("utm_medium"),
    utmCampaign: get("utm_campaign"),
    utmContent: get("utm_content"),
    utmTerm: get("utm_term"),
  };
}

// Converte hex (#rrggbb) para rgba com alfa (para derivar tons do tema)
function withAlpha(hex: string, alpha: number): string {
  const m = hex.replace("#", "");
  if (m.length !== 6) return hex;
  const r = parseInt(m.slice(0, 2), 16);
  const g = parseInt(m.slice(2, 4), 16);
  const b = parseInt(m.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function isLight(hex: string): boolean {
  const m = hex.replace("#", "");
  if (m.length < 6) return false;
  const r = parseInt(m.slice(0, 2), 16);
  const g = parseInt(m.slice(2, 4), 16);
  const b = parseInt(m.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) > 120;
}

// Variáveis CSS do tema aplicadas ao wrapper (todos os componentes herdam)
function themeVars(config: CheckoutConfig): Record<string, string> {
  const c = config.colors;
  return {
    backgroundColor: c.bg || "#07080a",
    color: c.text || "#ffffff",
    "--card": c.card || "#0d0e12",
    "--card-foreground": c.text || "#ffffff",
    "--popover": c.card || "#0d0e12",
    "--popover-foreground": c.text || "#ffffff",
    "--primary": c.accent || DEFAULT_CHECKOUT_COLOR,
    "--primary-foreground": isLight(c.accent || DEFAULT_CHECKOUT_COLOR) ? "#1c0a05" : "#ffffff",
    "--ring": c.accent || DEFAULT_CHECKOUT_COLOR,
    "--border": withAlpha(c.text || "#ffffff", 0.12),
    "--input": withAlpha(c.text || "#ffffff", 0.18),
    "--muted": withAlpha(c.text || "#ffffff", 0.06),
    "--muted-foreground": withAlpha(c.text || "#ffffff", 0.62),
    "--accent": withAlpha(c.text || "#ffffff", 0.08),
    "--accent-foreground": c.text || "#ffffff",
    "--secondary": withAlpha(c.text || "#ffffff", 0.08),
    "--secondary-foreground": c.text || "#ffffff",
  };
}

// Injeta o Meta Pixel do produto uma única vez por pixelId
function injectPixel(pixelId?: string | null) {
  if (!pixelId || typeof window === "undefined") return;
  try {
    const w = window as unknown as Record<string, unknown>;
    const loaded = (w.__rivoPixelLoaded as Record<string, boolean> | undefined) ?? {};
    if (loaded[pixelId]) return;
    loaded[pixelId] = true;
    w.__rivoPixelLoaded = loaded;

    if (typeof w.fbq !== "function") {
      const fbq = function (...args: unknown[]) {
        const self = fbq as unknown as FbqQueue;
        if (typeof self.callMethod === "function") self.callMethod(...args);
        else self.queue.push(args);
      } as FbqFn & FbqQueue;
      fbq.queue = [];
      fbq.loaded = true;
      fbq.version = "2.0";
      w.fbq = fbq;
      w._fbq = fbq;
      const script = document.createElement("script");
      script.async = true;
      script.src = "https://connect.facebook.net/en_US/fbevents.js";
      document.head.appendChild(script);
    }
    (w.fbq as FbqFn)("init", pixelId);
    (w.fbq as FbqFn)("track", "PageView");
  } catch {
    // O pixel nunca deve bloquear o checkout
  }
}

function trackPixelEvent(event: string, params?: Record<string, unknown>) {
  try {
    const w = window as unknown as { fbq?: FbqFn };
    if (typeof w.fbq === "function") w.fbq("track", event, params);
  } catch {
    // silencioso
  }
}

// ============ Contagem decrescente ============

function formatCountdown(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function CountdownBar({
  config,
  secondsLeft,
}: {
  config: CheckoutConfig;
  secondsLeft: number;
}) {
  const accent = config.colors.accent || DEFAULT_CHECKOUT_COLOR;
  const expired = secondsLeft <= 0;
  return (
    <div
      className={cn(
        "flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold",
        expired && "opacity-70"
      )}
      style={{
        backgroundColor: withAlpha(accent, 0.12),
        color: accent,
        border: `1px solid ${withAlpha(accent, 0.28)}`,
      }}
      role="timer"
      aria-live="off"
    >
      <Clock className="size-4" />
      <span>{expired ? "A oferta expirou" : config.texts.countdownText || "A oferta expira em"}</span>
      {!expired ? (
        <span className="mono tabular-nums">{formatCountdown(secondsLeft)}</span>
      ) : null}
    </div>
  );
}

// ============ Campo personalizado ============

const INPUT_CLS =
  "h-14 w-full rounded-xl border bg-white/[0.05] px-5 text-base text-foreground transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60";

const SELECT_CLS =
  "h-14 w-full rounded-xl border bg-white/[0.05] px-4 text-base text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 [&>option]:bg-[#0d0e12] [&>option]:text-foreground";

function CustomField({
  field,
  value,
  onChange,
}: {
  field: CheckoutCustomField;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = `cf-${field.id}`;
  const options = (field.options ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {field.label || "Campo"}
        {field.required ? <span className="text-destructive"> *</span> : null}
      </label>
      {field.type === "textarea" ? (
        <textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.placeholder}
          rows={3}
          className="w-full rounded-xl border bg-white/[0.05] px-5 py-3 text-base text-foreground transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        />
      ) : field.type === "select" ? (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={SELECT_CLS}>
          <option value="">{field.placeholder || "Escolhe uma opção"}</option>
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          type={field.type === "number" ? "number" : field.type === "email" ? "email" : "text"}
          inputMode={field.type === "number" ? "numeric" : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.placeholder}
          className={INPUT_CLS}
        />
      )}
    </div>
  );
}

// Copia com fallback: navigator.clipboard falha em contextos não seguros
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const done = document.execCommand("copy");
      document.body.removeChild(ta);
      return done;
    } catch {
      return false;
    }
  }
}

// ============ View ============

type Phase = "loading" | "notFound" | "form" | "payment" | "rejected";

export function CheckoutView(props: { slug?: string }) {
  const { slug } = props;
  const { toast } = useToast();

  const [phase, setPhase] = useState<Phase>("loading");
  const [notFoundMessage, setNotFoundMessage] = useState("Produto não disponível.");
  const [data, setData] = useState<CheckoutDataView | null>(null);
  const [order, setOrder] = useState<CheckoutOrderCreated | null>(null);
  const [orderStatus, setOrderStatus] = useState("AWAITING_PAYMENT");

  // Formulário
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState(""); // apenas dígitos (9)
  const [notes, setNotes] = useState("");
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});
  const [methodType, setMethodType] = useState("");
  const [bumpIds, setBumpIds] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);

  // Contagem decrescente (segundos restantes)
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const countdownExpired = secondsLeft !== null && secondsLeft <= 0;

  // Comprovativo
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [sendingProof, setSendingProof] = useState(false);
  const [proofSent, setProofSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedEntity, setCopiedEntity] = useState(false);

  const utmRef = useRef<UtmParams>({});

  // ---- Limpeza do object URL da pré-visualização ao desmontar ----
  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  // ---- Carregamento inicial (com retoma de encomenda pendente) ----
  useEffect(() => {
    if (!slug) return; // sem slug → renderiza o estado "não encontrado" diretamente
    let cancelled = false;
    utmRef.current = readUtmParams();

    // Se o visitante tem sessão iniciada (ex.: o produtor a testar o checkout),
    // memoriza para que «Voltar» regresse ao painel e não à página inicial.
    api("/api/auth/me")
      .then(() => setAuthedCache(true))
      .catch(() => undefined);

    (async () => {
      try {
        const res = await api<{ data: CheckoutDataView }>(
          `/api/checkout/${encodeURIComponent(slug)}`
        );
        if (cancelled) return;
        setData(res.data);
        if (res.data.paymentMethods.length > 0) {
          setMethodType(res.data.paymentMethods[0].type);
        }
        injectPixel(res.data.product.pixelId);

        // Arranca a contagem se o produtor a ativou
        const config = parseCheckoutConfig(res.data.product.checkoutConfig);
        if (config.countdown.enabled && config.countdown.minutes > 0) {
          setSecondsLeft(config.countdown.minutes * 60);
        }

        // Retoma encomenda pendente se o utilizador recarregou a página
        try {
          const saved = window.sessionStorage.getItem(orderKey(slug));
          if (saved) {
            const parsed = JSON.parse(saved) as CheckoutOrderCreated;
            if (
              parsed &&
              typeof parsed.orderNumber === "string" &&
              typeof parsed.reference === "string"
            ) {
              setOrder(parsed);
              setOrderStatus("AWAITING_PAYMENT");
              setPhase("payment");
              return;
            }
          }
        } catch {
          // sem encomenda pendente
        }
        setPhase("form");
      } catch (error) {
        if (cancelled) return;
        setNotFoundMessage(
          error instanceof Error ? error.message : "Produto não disponível."
        );
        setPhase("notFound");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [slug]);

  // ---- Tick da contagem ----
  useEffect(() => {
    if (secondsLeft === null || secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [secondsLeft !== null && secondsLeft > 0]);

  // ---- Polling do estado da encomenda (fase payment) ----
  useEffect(() => {
    if (phase !== "payment" || !order || !slug) return;
    let cancelled = false;

    const check = async () => {
      try {
        const res = await api<OrderStatusPayload>(
          `/api/orders/status?orderNumber=${encodeURIComponent(order.orderNumber)}`
        );
        if (cancelled) return;
        const status = res.order.status;
        setOrderStatus(status);
        if (status === "PAID") {
          try {
            window.sessionStorage.removeItem(orderKey(slug));
          } catch {
            // ignora
          }
          navigate({ view: "success", order: order.orderNumber });
        } else if (status === "REJECTED") {
          try {
            window.sessionStorage.removeItem(orderKey(slug));
          } catch {
            // ignora
          }
          setPhase("rejected");
        }
      } catch {
        // erro transitório: tenta novamente no próximo ciclo
      }
    };

    void check();
    const timer = window.setInterval(check, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [phase, order, slug]);

  // ---- Dados derivados ----
  const product = data?.product ?? null;
  const config = useMemo(() => parseCheckoutConfig(product?.checkoutConfig), [product]);
  const total =
    (product?.price ?? 0) +
    (data?.bumps ?? [])
      .filter((b) => bumpIds.has(b.id))
      .reduce((sum, b) => sum + b.price, 0);
  const method = data?.paymentMethods.find((m) => m.type === order?.paymentMethod) ?? null;
  const inReview = proofSent || orderStatus === "IN_REVIEW";

  const title = config.texts.headline || product?.headline || product?.name || "";
  const description = config.texts.subheadline || product?.description || "";
  const coverImage = config.images.cover || product?.image || "";

  // ---- Pixel: InitiateCheckout ao entrar na fase de pagamento ----
  useEffect(() => {
    if (phase === "payment")
      trackPixelEvent("InitiateCheckout", {
        value: product?.price ?? 0,
        currency: "AOA",
        content_name: title || product?.name || undefined,
      });
  }, [phase]);

  // Subtítulo do CTA: carteiras ativas (ex.: «PayPay ou Unitel Money»)
  const methodsSubtitle = useMemo(() => {
    const labels = (data?.paymentMethods ?? []).map((m) => paymentLabel(m.type));
    if (labels.length === 0) return "Pagamento por referência";
    if (labels.length === 1 || labels.length === 2) return labels.join(" ou ");
    return labels.join(" · ");
  }, [data]);

  const phoneDigits = phone.replace(/\D/g, "");
  const hasMethods = (data?.paymentMethods.length ?? 0) > 0 && methodType !== "";
  const canSubmit =
    hasMethods &&
    name.trim().length >= 2 &&
    EMAIL_REGEX.test(email.trim()) &&
    (!config.fields.phone || phoneDigits.length >= 9);

  // ---- Ações ----
  const copyReference = useCallback(async () => {
    if (!order) return;
    const done = await copyText(order.reference);
    if (done) {
      setCopied(true);
      toast({
        title: "Referência copiada",
        description: `Referência ${order.reference} na área de transferência.`,
      });
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      toast({
        variant: "destructive",
        title: "Não foi possível copiar",
        description: "Copia a referência manualmente.",
      });
    }
  }, [order, toast]);

  const copyEntity = useCallback(async () => {
    if (!order?.entity) return;
    const done = await copyText(`${order.entity} ${order.reference}`);
    if (done) {
      setCopiedEntity(true);
      toast({
        title: "Dados copiados",
        description: `Entidade ${order.entity} e referência ${order.reference} copiados.`,
      });
      window.setTimeout(() => setCopiedEntity(false), 2000);
    } else {
      toast({
        variant: "destructive",
        title: "Não foi possível copiar",
        description: "Copia os dados manualmente.",
      });
    }
  }, [order, toast]);

  function toggleBump(id: string) {
    setBumpIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!slug || !data || submitting || !canSubmit) return;
    if (countdownExpired) {
      toast({
        variant: "destructive",
        title: "A oferta expirou",
        description: "Recarrega a página para ver a oferta atual.",
      });
      return;
    }

    setSubmitting(true);
    api<{ order: CheckoutOrderCreated }>(`/api/checkout/${encodeURIComponent(slug)}`, {
      method: "POST",
      body: JSON.stringify({
        name: name.trim(),
        email: email.trim(),
        phone: config.fields.phone ? `+244 ${phoneDigits}` : "",
        paymentMethod: methodType,
        bumpIds: bumpIds.size > 0 ? Array.from(bumpIds) : undefined,
        customData:
          notes.trim() || Object.keys(customAnswers).length > 0
            ? {
                ...(notes.trim() ? { Notas: notes.trim() } : {}),
                ...Object.fromEntries(
                  config.customFields
                    .map((f) => [f.label || f.id, (customAnswers[f.id] ?? "").trim()])
                    .filter(([, v]) => v)
                ),
              }
            : undefined,
        ...utmRef.current,
      }),
    })
      .then((res) => {
        setOrder(res.order);
        setOrderStatus("AWAITING_PAYMENT");
        setPhase("payment");
        trackPixelEvent("Purchase", {
          value: total,
          currency: "AOA",
          content_name: title || product?.name || undefined,
        });
        try {
          window.sessionStorage.setItem(orderKey(slug), JSON.stringify(res.order));
        } catch {
          // sessionStorage indisponível: o fluxo continua na mesma
        }
        toast({
          title: "Encomenda criada",
          description: `Paga via ${paymentLabel(res.order.paymentMethod)}${
            res.order.entity ? ` · entidade ${res.order.entity}` : ""
          } · referência ${res.order.reference}. Depois envia o comprovativo.`,
        });
      })
      .catch((error: unknown) => {
        toast({
          variant: "destructive",
          title: "Não foi possível criar a encomenda",
          description: error instanceof Error ? error.message : "Tenta novamente.",
        });
      })
      .finally(() => setSubmitting(false));
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (!file) return;
    const isImage = file.type.startsWith("image/");
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (!isImage && !isPdf) {
      toast({
        variant: "destructive",
        title: "Ficheiro inválido",
        description: "Escolhe um print (imagem) ou um PDF do comprovativo.",
      });
      return;
    }
    if (file.size > MAX_PROOF_BYTES) {
      toast({
        variant: "destructive",
        title: "Ficheiro demasiado grande",
        description: "O comprovativo deve ter no máximo 10MB.",
      });
      return;
    }
    // Pré-visualização (object URL, apenas imagens) criada no evento, sem effect
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
    setProofFile(file);
    if (file.type.startsWith("image/")) {
      const url = URL.createObjectURL(file);
      previewUrlRef.current = url;
      setProofPreview(url);
    } else {
      setProofPreview(null);
    }
  }

  function handleSendProof(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!order || !proofFile || sendingProof) return;
    setSendingProof(true);

    // Imagens são comprimidas no cliente (foto de celular 4–12MB → ~0,3MB):
    // evita estourar o limite de corpo dos serverless (Vercel 4.5MB) e acelera
    // muito o envio. PDFs seguem originais até ao limite do servidor.
    const prepare = proofFile.type.startsWith("image/")
      ? compressImage(proofFile)
      : Promise.resolve(proofFile);

    prepare.then((prepared) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== "string") {
          setSendingProof(false);
          toast({
            variant: "destructive",
            title: "Não foi possível ler o ficheiro",
            description: "Tenta novamente com outro ficheiro.",
          });
          return;
        }
        api<{ ok: boolean }>("/api/orders/proof", {
          method: "POST",
          body: JSON.stringify({
            orderNumber: order.orderNumber,
            proofImage: reader.result,
            paymentDate: paymentDate || undefined,
          }),
        })
          .then(() => {
            setProofSent(true);
            toast({
              title: "Comprovativo enviado",
              description: "O vendedor recebeu o teu comprovativo e vai analisá-lo.",
            });
          })
          .catch((error: unknown) => {
            toast({
              variant: "destructive",
              title: "Não foi possível enviar o comprovativo",
              description: error instanceof Error ? error.message : "Tenta novamente.",
            });
          })
          .finally(() => setSendingProof(false));
      };
      reader.onerror = () => {
        setSendingProof(false);
        toast({
          variant: "destructive",
          title: "Não foi possível ler o ficheiro",
          description: "Tenta novamente com outro ficheiro.",
        });
      };
      reader.readAsDataURL(prepared);
    });
  }

  // ---- Render ----
  const accent = config.colors.accent || DEFAULT_CHECKOUT_COLOR;
  const buttonColor = config.colors.button || accent;
  const buttonFg = isLight(buttonColor) ? "#1c0a05" : "#ffffff";
  const footerText = config.texts.footer || "Checkout processado pela RIVO.";
  // Texto do CTA configurável pelo produtor (checkoutConfig.texts.buttonText)
  const ctaLabel =
    config.texts.buttonText.trim().length > 0
      ? config.texts.buttonText
      : "Pagamento por Referência";

  return (
    <div
      className="relative flex min-h-screen flex-col [color-scheme:dark] transition-colors duration-300"
      style={themeVars(config)}
    >
      {/* Fundo Aurora RIVO: brilhos quentes + grão de filme + vinheta */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(52% 38% at 82% -6%, rgba(255, 47, 58, 0.11) 0%, transparent 100%)," +
              "radial-gradient(46% 34% at 8% 18%, rgba(255, 107, 74, 0.08) 0%, transparent 100%)," +
              "radial-gradient(60% 42% at 50% 108%, rgba(255, 179, 71, 0.07) 0%, transparent 100%)",
          }}
        />
        <div className="grain" />
        <div className="vignette" />
      </div>

      <main className="relative flex-1 px-3 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pt-10 sm:pb-[max(2.5rem,env(safe-area-inset-bottom))]">
        {/* ---------- Carregamento inicial ---------- */}
        {phase === "loading" && (
          <div className="flex min-h-[60vh] items-center justify-center">
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              A carregar…
            </p>
          </div>
        )}

        {/* ---------- Produto não encontrado ---------- */}
        {!slug || phase === "notFound" ? (
          <div className="px-5 py-24 text-center">
            <FileQuestion className="mx-auto size-12 text-muted-foreground" />
            <h1 className="mt-4 text-2xl font-bold sm:text-3xl">Produto não encontrado</h1>
            <p className="mt-3 text-muted-foreground">
              {slug ? notFoundMessage : "Não foi possível identificar o produto."}
            </p>
          </div>
        ) : null}

        {/* ---------- Fases form / payment ---------- */}
        {slug && (phase === "form" || (phase === "payment" && order)) && product && data && (
          <div className="mx-auto w-full max-w-xl">
            {/* Logótipo do produtor (se configurado) */}
            {config.images.logo && phase === "form" ? (
              <img
                src={config.images.logo}
                alt={title}
                className="mx-auto mb-5 h-8 w-auto max-w-48 object-contain"
              />
            ) : null}

            {/* Cartão principal */}
            <div className="overflow-hidden rounded-3xl border shadow-[0_24px_80px_-24px_rgba(0,0,0,0.8)]" style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}>
              {/* Banner promocional (opcional) */}
              {config.images.banner ? (
                <img
                  src={config.images.banner}
                  alt="Banner promocional"
                  loading="lazy"
                  decoding="async"
                  className="block max-h-56 w-full object-cover"
                />
              ) : null}

              {/* Barra: pagamento por referência */}
              <div
                className="flex items-center justify-center gap-2 py-3 text-base font-bold text-foreground"
                style={{ backgroundColor: "rgba(7, 8, 10, 0.7)" }}
              >
                <Lock className="size-5" style={{ color: accent }} />
                Pagamento por referência
              </div>

              <div className="p-5 sm:p-7">
                {/* Cabeçalho do produto */}
                <div className="flex gap-4 pb-6" style={{ borderBottom: "1px solid var(--border)" }}>
                  {coverImage ? (
                    <img
                      src={coverImage}
                      alt={product.name}
                      className="size-24 shrink-0 rounded-xl object-cover shadow-md sm:size-28"
                    />
                  ) : (
                    <div className="grid size-24 shrink-0 place-items-center rounded-xl bg-white/5 sm:size-28">
                      <FileText className="size-8 text-muted-foreground" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <h1 className="text-xl font-bold leading-tight sm:text-2xl">{title}</h1>
                    {description && (
                      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{description}</p>
                    )}
                    <p className="mt-3 text-xl font-bold sm:text-2xl" style={{ color: accent }}>
                      {formatKz(product.price)} Kz
                    </p>
                  </div>
                </div>

                {/* ===== FASE 1: formulário ===== */}
                {phase === "form" ? (
                  <form onSubmit={handleSubmit} className="space-y-4 pt-6">
                    {config.countdown.enabled && secondsLeft !== null ? (
                      <CountdownBar config={config} secondsLeft={secondsLeft} />
                    ) : null}

                    <h2 className="text-xl font-bold">Os teus dados</h2>

                    <input
                      aria-label="Nome completo"
                      placeholder="Nome completo"
                      className={INPUT_CLS}
                      required
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />

                    {config.fields.phone ? (
                      <div
                        className="flex h-14 items-center rounded-xl border px-5 transition-colors focus-within:ring-2 focus-within:ring-ring/60"
                        style={{ borderColor: "var(--input)", backgroundColor: "rgba(255,255,255,0.05)" }}
                      >
                        <span className="mr-3 shrink-0 text-base text-muted-foreground">
                          🇦🇴 +244
                        </span>
                        <input
                          aria-label="Telefone"
                          type="tel"
                          required
                          inputMode="numeric"
                          autoComplete="tel-national"
                          placeholder="9XX XXX XXX"
                          className="h-full w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value.replace(/[^0-9 ]/g, "").slice(0, 11))}
                        />
                      </div>
                    ) : null}

                    <input
                      aria-label="Email"
                      placeholder="Email"
                      className={INPUT_CLS}
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />

                    {/* Campos personalizados do produtor */}
                    {config.customFields.map((field) => (
                      <CustomField
                        key={field.id}
                        field={field}
                        value={customAnswers[field.id] ?? ""}
                        onChange={(value) =>
                          setCustomAnswers((prev) => ({ ...prev, [field.id]: value }))
                        }
                      />
                    ))}

                    {config.fields.notes ? (
                      <div className="space-y-2">
                        <label htmlFor="checkout-notes" className="text-sm font-medium text-foreground">
                          Notas para o produtor
                        </label>
                        <textarea
                          id="checkout-notes"
                          rows={3}
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Alguma informação que queiras partilhar (opcional)"
                          className="w-full rounded-xl border bg-white/[0.05] px-5 py-3 text-base text-foreground transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                        />
                      </div>
                    ) : null}

                    {/* Order bumps (multi-seleção) */}
                    {data.bumps.length > 0 ? (
                      <div className="space-y-3 pt-2">
                        <p className="flex items-center gap-2 font-bold">
                          <Flame className="size-4" style={{ color: accent }} />
                          Aproveita e adiciona:
                        </p>
                        {data.bumps.map((bump) => {
                          const checked = bumpIds.has(bump.id);
                          return (
                            <label
                              key={bump.id}
                              className="relative block cursor-pointer rounded-2xl border-2 border-dashed p-5 transition-colors"
                              style={{
                                borderColor: checked ? accent : withAlpha(accent, 0.35),
                                backgroundColor: checked
                                  ? withAlpha(accent, 0.12)
                                  : "rgba(255,255,255,0.03)",
                              }}
                            >
                              <input
                                type="checkbox"
                                className="sr-only"
                                checked={checked}
                                onChange={() => toggleBump(bump.id)}
                                aria-label={bump.title}
                              />
                              <span
                                className="absolute right-5 top-5 grid size-6 place-items-center rounded-full border-2 transition-colors"
                                style={{
                                  borderColor: checked ? accent : "rgba(255,255,255,0.25)",
                                  backgroundColor: checked ? accent : "transparent",
                                  color: checked ? buttonFg : "transparent",
                                }}
                              >
                                <Check className="size-4" />
                              </span>
                              <span
                                className="text-xs font-bold uppercase tracking-wide"
                                style={{ color: accent }}
                              >
                                Oferta especial
                              </span>
                              <span className="mt-3 block min-w-0 pr-6">
                                <span className="block font-bold uppercase">{bump.title}</span>
                                <span className="mt-1 block text-sm text-muted-foreground">
                                  {bump.description || "Oferta complementar exclusiva"}
                                </span>
                                <span
                                  className="mt-2 block text-lg font-bold"
                                  style={{ color: accent }}
                                >
                                  + {formatKz(bump.price)} Kz{" "}
                                  <span className="text-xs font-normal text-muted-foreground">
                                    adicionar
                                  </span>
                                </span>
                              </span>
                              <span
                                className="mt-2 block text-center text-sm"
                                style={{ color: accent }}
                              >
                                {checked ? "Adicionado ao pedido" : "Toque para adicionar ao pedido"}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    ) : null}

                    {/* Total + método + CTA */}
                    <div className="pt-5" style={{ borderTop: "1px solid var(--border)" }}>
                      <div className="flex items-center justify-between rounded-2xl bg-white/[0.05] px-5 py-5">
                        <span className="font-semibold">Total a pagar:</span>
                        <span className="text-xl font-bold sm:text-2xl" style={{ color: accent }}>
                          {formatKz(total)} Kz
                        </span>
                      </div>

                      <p className="pt-4 text-center text-sm text-muted-foreground">
                        Escolhe o método de pagamento
                      </p>

                      {data.paymentMethods.length === 0 ? (
                        <p className="mt-3 rounded-xl bg-white/5 p-4 text-center text-sm text-muted-foreground">
                          Este vendedor ainda não tem métodos de pagamento ativos. Contacta o
                          vendedor para finalizares a compra.
                        </p>
                      ) : null}

                      {data.paymentMethods.length > 1 ? (
                        <div
                          className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2"
                          role="radiogroup"
                          aria-label="Método de pagamento"
                        >
                          {data.paymentMethods.map((m, index) => {
                            const Icon = PAYMENT_METHOD_ICONS[m.type] ?? Wallet;
                            const active = methodType === m.type;
                            return (
                              <button
                                key={`${m.type}-${index}`}
                                type="button"
                                onClick={() => setMethodType(m.type)}
                                aria-pressed={active}
                                className="flex min-h-[56px] items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors"
                                style={
                                  active
                                    ? {
                                        borderColor: accent,
                                        backgroundColor: withAlpha(accent, 0.12),
                                      }
                                    : {
                                        borderColor: "var(--border)",
                                        backgroundColor: "rgba(255,255,255,0.03)",
                                      }
                                }
                              >
                                <Icon className="size-4 shrink-0" style={{ color: active ? accent : undefined }} />
                                <span className="min-w-0">
                                  <span className="block truncate text-sm font-semibold">
                                    {paymentLabel(m.type)}
                                  </span>
                                  <span className="block truncate text-xs text-muted-foreground">
                                    {m.accountNumber}
                                  </span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : null}

                      <button
                        type="submit"
                        disabled={submitting || !canSubmit || countdownExpired}
                        className="mt-3 flex w-full items-center justify-center gap-3 rounded-2xl px-4 py-4 text-left transition disabled:opacity-60 sm:px-5"
                        style={{ backgroundColor: buttonColor, color: buttonFg }}
                      >
                        <span
                          className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/90"
                          style={{ color: buttonColor }}
                        >
                          {submitting ? (
                            <Loader2 className="size-6 animate-spin" />
                          ) : (
                            <Wallet className="size-6" />
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-base font-bold sm:text-lg">
                            {submitting ? "A gerar referência…" : ctaLabel}
                          </span>
                          <span className="block text-sm opacity-80">{methodsSubtitle}</span>
                        </span>
                      </button>

                      {!canSubmit ? (
                        <p className="pt-3 text-center text-sm text-muted-foreground">
                          Preenche os campos acima para continuar
                        </p>
                      ) : null}
                    </div>
                  </form>
                ) : null}

                {/* ===== FASE 2: pagamento ===== */}
                {phase === "payment" && order ? (
                  <div className="space-y-6 pt-6">
                    {/* Encomenda + total */}
                    <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
                      <p className="min-w-0 text-sm text-muted-foreground">
                        Encomenda{" "}
                        <span className="mono break-all font-semibold text-foreground">
                          {order.orderNumber}
                        </span>
                      </p>
                      <p
                        className="shrink-0 whitespace-nowrap text-xl font-bold sm:text-2xl"
                        style={{ color: accent }}
                      >
                        {formatKz(order.total)} Kz
                      </p>
                    </div>

                    {/* Entidade + referência (nome da entidade + código acima da referência) */}
                    <div
                      className="grid grid-cols-1 gap-4 rounded-2xl p-5 sm:grid-cols-2 sm:gap-3"
                      style={{
                        backgroundColor: withAlpha(accent, 0.1),
                        border: `1px solid ${withAlpha(accent, 0.28)}`,
                      }}
                    >
                      <div>
                        <span className="text-xs text-muted-foreground">Entidade</span>
                        <p className="mt-1 mono text-xl font-bold sm:text-2xl">{order.entity}</p>
                        <p className="mt-0.5 text-xs font-semibold" style={{ color: accent }}>
                          {order.entityName ?? paymentEntityName(order.paymentMethod)}
                        </p>
                      </div>
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground">Referência</span>
                          <button
                            type="button"
                            onClick={copyReference}
                            aria-label="Copiar referência"
                            className="grid size-11 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
                          >
                            {copied ? <Check className="size-4 text-primary" /> : <Copy className="size-4" />}
                          </button>
                        </div>
                        <p className="mt-1 break-all mono text-xl font-bold sm:text-2xl">{order.reference}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">Conta do vendedor</p>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
                        <div>
                          <span className="text-xs text-muted-foreground">Valor</span>
                          <p className="mt-1 mono text-lg font-bold">{formatKz(order.total)} Kz</p>
                        </div>
                        <button
                          type="button"
                          onClick={copyEntity}
                          aria-label="Copiar entidade"
                          className="min-h-11 rounded-lg border px-4 text-sm font-semibold transition-colors"
                          style={{
                            borderColor: withAlpha(accent, 0.35),
                            color: accent,
                          }}
                        >
                          {copiedEntity ? "Dados copiados" : "Copiar dados"}
                        </button>
                      </div>
                    </div>

                    {/* Como pagar */}
                    <div>
                      <h2 className="font-semibold">Como pagar</h2>
                      <ol className="mt-3 space-y-2.5">
                        {[
                          `Abre a aplicação ${order.entityName ?? paymentEntityName(order.paymentMethod)}.`,
                          "Escolhe Pagamentos → Pagamento por referência.",
                          order.entity || order.entityName
                            ? `Introduz a entidade ${order.entity || order.entityName} e a referência ${order.reference}.`
                            : `Introduz a referência ${order.reference}.`,
                          `Confirma o valor a pagar: ${formatKz(order.total)} Kz.`,
                          "Finaliza o pagamento e guarda o comprovativo (captura de ecrã ou PDF).",
                          "Volta a esta página e envia o comprovativo na área abaixo.",
                        ].map((step, index) => (
                          <li key={step} className="flex gap-3 text-sm text-muted-foreground">
                            <span
                              className="grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold"
                              style={{
                                backgroundColor: accent,
                                color: isLight(accent) ? "#1c0a05" : "#ffffff",
                              }}
                            >
                              {index + 1}
                            </span>
                            <span className="min-w-0 flex-1 pt-0.5">{step}</span>
                          </li>
                        ))}
                      </ol>
                      {order.instructions ? (
                        <p className="mt-3 rounded-lg bg-white/5 p-3 text-sm text-muted-foreground">
                          {order.instructions}
                        </p>
                      ) : null}
                    </div>

                    {/* Comprovativo */}
                    {inReview ? (
                      <div
                        className="rounded-xl p-4 text-center text-sm font-medium"
                        style={{
                          backgroundColor: withAlpha(ACTION_COLOR, 0.12),
                          border: `1px solid ${withAlpha(ACTION_COLOR, 0.3)}`,
                          color: ACTION_COLOR,
                        }}
                      >
                        <Loader2 className="mx-auto mb-2 size-5 animate-spin" />
                        {proofSent && orderStatus === "AWAITING_PAYMENT"
                          ? "Comprovativo enviado com sucesso. O vendedor vai verificar o pagamento."
                          : "Em análise: estamos a verificar o teu pagamento. Esta página atualiza automaticamente."}
                      </div>
                    ) : (
                      <form onSubmit={handleSendProof} className="space-y-4">
                        <label
                          htmlFor="payment-proof"
                          className="flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-5 py-8 text-center transition-colors hover:brightness-125"
                          style={{
                            borderColor: withAlpha(ACTION_COLOR, 0.55),
                            backgroundColor: withAlpha(ACTION_COLOR, 0.08),
                          }}
                        >
                          {proofPreview ? (
                            <img
                              src={proofPreview}
                              alt="Pré-visualização do comprovativo"
                              loading="lazy"
                              decoding="async"
                              className="max-h-40 rounded-lg object-contain"
                              style={{ border: `1px solid ${withAlpha(ACTION_COLOR, 0.4)}` }}
                            />
                          ) : (
                            <span
                              className="grid size-14 place-items-center rounded-full"
                              style={{ backgroundColor: ACTION_COLOR, color: ACTION_FG }}
                            >
                              <Upload className="size-7" />
                            </span>
                          )}
                          <span className="text-base font-bold sm:text-lg" style={{ color: ACTION_COLOR }}>
                            Enviar comprovativo de pagamento
                          </span>
                          <span className="text-sm" style={{ color: withAlpha(ACTION_COLOR, 0.85) }}>
                            {proofFile
                              ? proofFile.name
                              : "Toca para escolher o print do pagamento ou PDF, até 10 MB"}
                          </span>
                          <input
                            id="payment-proof"
                            type="file"
                            required
                            accept="image/*,application/pdf"
                            className="sr-only"
                            onChange={handleFileChange}
                          />
                        </label>

                        <div className="space-y-1.5">
                          <label htmlFor="payment-date" className="text-sm font-medium text-foreground">
                            Data do pagamento
                          </label>
                          <input
                            id="payment-date"
                            type="date"
                            value={paymentDate}
                            onChange={(e) => setPaymentDate(e.target.value)}
                            className={cn(INPUT_CLS, "[color-scheme:dark]")}
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={sendingProof || !proofFile}
                          className="h-14 w-full rounded-xl text-base font-semibold transition disabled:opacity-50"
                          style={{ backgroundColor: ACTION_COLOR, color: ACTION_FG }}
                        >
                          {sendingProof ? "A enviar…" : "Enviar comprovativo"}
                        </button>
                      </form>
                    )}

                    {/* Dados do método (titular) */}
                    {method?.accountName ? (
                      <p className="text-center text-xs text-muted-foreground">
                        Titular da conta: {method.accountName}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>

            {/* Texto legal */}
            <p className="mt-6 px-2 text-center text-sm leading-6 text-muted-foreground">
              Ao continuar, declaro que concordo que a RIVO processa este pedido em nome do
              vendedor e não é responsável pelo conteúdo do produto. A encomenda só é aprovada
              depois de o vendedor confirmar o pagamento; o envio do comprovativo, por si só, não
              confirma a compra.
            </p>

            {/* Rodapé do checkout */}
            <p className="mt-5 pb-2 text-center text-xs text-muted-foreground">{footerText}</p>
          </div>
        )}

        {/* ---------- FASE 3: pagamento rejeitado ---------- */}
        {slug && phase === "rejected" && (
          <div className="flex min-h-[60vh] items-center justify-center px-3">
            <div
              className="w-full max-w-md rounded-3xl border p-8 text-center"
              style={{
                borderColor: "rgba(229, 72, 77, 0.4)",
                backgroundColor: "rgba(229, 72, 77, 0.08)",
              }}
            >
              <XCircle className="mx-auto size-12 text-destructive" />
              <h1 className="mt-3 text-xl font-bold sm:text-2xl">Pagamento rejeitado</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                O comprovativo não foi aceite. Contacta o vendedor e tenta novamente.
              </p>
              <Button
                variant="outline"
                onClick={goBackSmart}
                className="mt-5 h-12 w-full sm:w-auto sm:px-8"
              >
                Voltar
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
