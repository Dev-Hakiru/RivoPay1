"use client";

// ============ RIVO — Landing cinematográfica (aurora quente, CSS puro) ============
// Animações 100% CSS (sem framer-motion): rápido, fluido e responsivo.

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  CreditCard,
  LayoutDashboard,
  Layers,
  Link2,
  Menu,
  Package,
  PackageCheck,
  ShoppingBag,
  Smartphone,
  Target,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  Webhook,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { navigate } from "@/lib/client";
import { cn } from "@/lib/utils";

// ============ Dados ============

const NAV_LINKS = [
  { id: "como-funciona", label: "Como funciona" },
  { id: "funcionalidades", label: "Funcionalidades" },
  { id: "integracoes", label: "Integrações" },
  { id: "precos", label: "Preços" },
] as const;

const STEPS: { num: string; icon: LucideIcon; title: string; text: string }[] = [
  {
    num: "01",
    icon: Package,
    title: "Cria o teu produto",
    text: "Adiciona o teu ebook, curso, mentoria ou qualquer produto digital com uploads de imagem e ficheiro. Define o preço e prepara a oferta.",
  },
  {
    num: "02",
    icon: CreditCard,
    title: "Personaliza o checkout",
    text: "Cores, botões, textos, imagens, contagem e campos: o checkout é 100% teu. Partilha o link com os teus clientes.",
  },
  {
    num: "03",
    icon: Wallet,
    title: "Recebe pagamentos",
    text: "PayPay e Unitel Money já configurados. Só precisas de colocar o número da tua conta.",
  },
  {
    num: "04",
    icon: Truck,
    title: "Entrega o teu produto",
    text: "Depois da confirmação do pagamento, o cliente recebe o download ou acesso à área de membros automaticamente.",
  },
];

const FEATURES: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: LayoutDashboard,
    title: "Dashboard inteligente",
    text: "Vendas, encomendas, produtos e resultados num único painel.",
  },
  {
    icon: CreditCard,
    title: "Checkout 100% personalizável",
    text: "Campos, cores, botões, textos, imagens e contagem decrescente.",
  },
  {
    icon: Wallet,
    title: "Métodos pré configurados",
    text: "O produtor apenas coloca a referência. O cliente paga por referência com instruções claras.",
  },
  {
    icon: PackageCheck,
    title: "Entrega de produtos",
    text: "Upload de ebooks, PDFs, vídeos e entrega automática após confirmação.",
  },
  {
    icon: Layers,
    title: "Order Bump",
    text: "Ofertas complementares no checkout para aumentar o valor de cada encomenda.",
  },
  {
    icon: Target,
    title: "Pixel Meta",
    text: "Configura o teu Pixel e acompanha as conversões das campanhas.",
  },
  {
    icon: Webhook,
    title: "Webhooks e automações",
    text: "Liga a RIVO às tuas ferramentas e automatiza processos.",
  },
  {
    icon: Users,
    title: "Área de membros",
    text: "Cursos, módulos e aulas num espaço exclusivo para os teus alunos.",
  },
];

const INTEGRATIONS: { icon: LucideIcon; name: string; text: string }[] = [
  {
    icon: Wallet,
    name: "PayPay",
    text: "Pagamento por referência para clientes em Angola. Entidade 10116.",
  },
  {
    icon: Smartphone,
    name: "Unitel Money",
    text: "Pagamentos por referência pela rede Unitel Money. Entidade 00930.",
  },
  {
    icon: Target,
    name: "Meta Pixel",
    text: "Eventos e conversões das tuas campanhas.",
  },
  {
    icon: TrendingUp,
    name: "UTMify",
    text: "Atribui vendas às campanhas com parâmetros UTM.",
  },
  {
    icon: Webhook,
    name: "Webhooks",
    text: "Liga a RIVO a outras aplicações e automatiza processos.",
  },
];

interface Plan {
  id: "TRIAL" | "STARTER" | "PRO" | "BUSINESS";
  name: string;
  price: string;
  period: string;
  meta: string;
  features: string[];
  excluded?: string[];
  cta: string;
  featured?: boolean;
}

const PLANS: Plan[] = [
  {
    id: "TRIAL",
    name: "Teste gratuito",
    price: "Grátis",
    period: "3 dias · Até 2 produtos",
    meta: "Experimenta a plataforma sem custos.",
    features: [
      "Acesso ao dashboard",
      "Criar até 2 produtos",
      "Gerir encomendas",
      "Métodos de pagamento",
    ],
    excluded: ["Sem UTMify", "Sem funcionalidades exclusivas dos planos pagos"],
    cta: "Começar teste gratuito",
  },
  {
    id: "STARTER",
    name: "Starter",
    price: "5 000 Kz",
    period: "/30 dias",
    meta: "Para começares a vender",
    features: [
      "Até 3 produtos",
      "Checkout por produto",
      "Upload de ebooks",
      "Entrega após aprovação",
      "Dashboard de vendas",
      "Meta Pixel",
      "Webhooks básicos",
      "Agente RIVO",
    ],
    cta: "Criar conta e escolher Starter",
  },
  {
    id: "PRO",
    name: "Pro",
    price: "12 000 Kz",
    period: "/30 dias",
    meta: "Para quem quer escalar as vendas",
    features: [
      "Todas as funcionalidades Starter",
      "Integração UTMify",
      "Meta Pixel + Conversions API",
      "Webhooks",
      "Agente RIVO",
      "Estatísticas avançadas",
      "Order Bumps",
      "Automação de vendas",
    ],
    cta: "Criar conta e escolher Pro",
    featured: true,
  },
  {
    id: "BUSINESS",
    name: "Business",
    price: "25 000 Kz",
    period: "/30 dias",
    meta: "Para negócios que precisam de tudo",
    features: [
      "Produtos ilimitados",
      "Todas as funcionalidades Pro",
      "Todas as integrações",
      "Webhooks avançados",
      "Gestão avançada de encomendas",
      "Suporte prioritário",
    ],
    cta: "Criar conta e escolher Business",
  },
];

// Ações mostradas na command palette do hero
const PALETTE_ACTIONS: { icon: LucideIcon; label: string; hint: string }[] = [
  { icon: Package, label: "Criar novo produto", hint: "P" },
  { icon: Link2, label: "Gerar link de checkout", hint: "C" },
  { icon: ShoppingBag, label: "Ver encomendas de hoje", hint: "E" },
  { icon: Target, label: "Configurar Meta Pixel", hint: "M" },
  { icon: Webhook, label: "Ligar webhook", hint: "W" },
  { icon: TrendingUp, label: "Ver estatísticas de vendas", hint: "S" },
];

const STATS = [
  { label: "Receita · 30 dias", value: "128 500 Kz", delta: "+12%" },
  { label: "Encomendas hoje", value: "34", delta: "+6" },
];

// ============ Helpers de UI ============

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
}

// Revelação ao scroll: IntersectionObserver + transição CSS (leve, sem libs)
function Reveal({
  children,
  className,
  delay = 0,
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  as?: "div" | "section" | "li" | "article";
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      // Sem suporte: revela de forma assíncrona para evitar cascata de render
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag
      // @ts-expect-error ref polimórfico
      ref={ref}
      className={`reveal ${visible ? "reveal-in" : ""} ${className ?? ""}`}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </Tag>
  );
}

// ============ Command palette (mockup dark glass) ============

function PaletteMockup() {
  return (
    <div
      className="glass-panel w-full max-w-md rounded-2xl p-1.5 shadow-2xl"
      role="img"
      aria-label="Pré-visualização do painel de comandos RIVO"
    >
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <span className="dot-pulse size-2 rounded-full bg-amber" aria-hidden />
        <span className="mono text-xs text-neutral-3">rivo ›</span>
        <span className="mono text-xs text-white">criar produto</span>
        <span className="caret-blink ml-0.5 inline-block h-3.5 w-px bg-white/80" aria-hidden />
        <span className="mono ml-auto hidden text-[10px] text-neutral-3 sm:inline">
          ESC
        </span>
      </div>
      <div className="relative border-t border-white/8 pt-1.5">
        {/* Linha ativa que varre a lista */}
        <div
          className="absolute inset-x-1.5 top-[7px] h-9 rounded-lg"
          style={{
            background:
              "linear-gradient(90deg, rgba(255,47,58,0.16), rgba(255,179,71,0.14))",
            border: "1px solid rgba(255,107,74,0.35)",
          }}
          aria-hidden
        >
          <span className="palette-sweep block h-full w-full rounded-lg" />
        </div>
        <ul className="relative">
          {PALETTE_ACTIONS.map((action) => {
            const Icon = action.icon;
            return (
              <li
                key={action.label}
                className="flex h-9 items-center gap-2.5 px-3"
              >
                <Icon className="size-3.5 shrink-0 text-neutral-3" aria-hidden />
                <span className="flex-1 truncate text-xs text-neutral-2">{action.label}</span>
                <kbd className="mono rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-neutral-3">
                  {action.hint}
                </kbd>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

// ============ View ============

export function LandingView() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [navHidden, setNavHidden] = useState(false);
  const lastYRef = useRef(0);

  // Navbar sempre fixa no topo, mas esconde-se ao descer a página e regressa
  // ao subir (nunca desce fisicamente com o conteúdo).
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 24);
      const lastY = lastYRef.current;
      if (Math.abs(y - lastY) > 8) {
        setNavHidden(y > lastY && y > 140);
        lastYRef.current = y;
      }
    };
    lastYRef.current = window.scrollY;
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="relative flex min-h-screen flex-col bg-canvas text-white">
      <a
        href="#hero"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-black"
      >
        Saltar para o conteúdo
      </a>

      {/* ---------- Aurora (palco fixo de fundo) ---------- */}
      <div className="aurora-stage" aria-hidden>
        <div className="blade blade-1" />
        <div className="blade blade-2" />
        <div className="blade blade-3" />
        <div className="blade blade-4" />
        <div className="blade blade-5" />
        <div className="grain" />
        <div className="vignette" />
      </div>

      {/* ---------- Nav pílula fixa no topo ---------- */}
      <header
        className={cn(
          "fixed inset-x-0 top-4 z-50 flex justify-center px-4 transition-transform duration-300 ease-out will-change-transform",
          navHidden && !menuOpen && "-translate-y-[140%]"
        )}
      >
        <nav
          aria-label="Navegação principal"
          className={cn(
            "glass-panel flex w-full max-w-3xl min-w-0 items-center gap-1 rounded-full py-1.5 pl-2 pr-1.5 transition-all duration-300 sm:gap-2",
            scrolled && "shadow-[0_8px_30px_rgba(0,0,0,0.45)] backdrop-blur-xl"
          )}
        >
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            className="flex min-h-11 items-center gap-2 rounded-full px-3 transition-transform active:scale-[0.98]"
            aria-label="RIVO, voltar ao topo"
          >
            <span
              className="flex size-6 items-center justify-center rounded-md text-[11px] font-extrabold tracking-tight"
              style={{
                background: "linear-gradient(135deg, #ffb347, #ff6b4a 55%, #ff2f3a)",
                color: "#1a0505",
              }}
              aria-hidden
            >
              R
            </span>
            <span className="text-sm font-bold tracking-tight">RIVO</span>
          </button>

          <div className="mx-auto hidden items-center md:flex">
            {NAV_LINKS.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => scrollToId(link.id)}
                className="rounded-full px-3 py-1.5 text-[13px] text-neutral-2 transition-colors hover:bg-white/8 hover:text-white"
              >
                {link.label}
              </button>
            ))}
          </div>

          <div className="ml-auto flex items-center gap-1 md:ml-0 sm:gap-1.5">
            <button
              type="button"
              onClick={() => navigate({ view: "auth" })}
              className="min-h-11 rounded-full px-4 text-sm text-neutral-2 transition-colors hover:text-white active:scale-[0.98] sm:px-3"
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => navigate({ view: "auth" })}
              className="min-h-11 rounded-full bg-white px-4 text-sm font-semibold text-canvas transition-transform hover:scale-[1.03] active:scale-[0.98] sm:px-3.5"
            >
              Criar conta
            </button>
            <button
              type="button"
              className="flex size-11 items-center justify-center rounded-full text-neutral-2 transition-transform active:scale-[0.95] md:hidden"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
            >
              {menuOpen ? <X className="size-4" /> : <Menu className="size-4" />}
            </button>
          </div>
        </nav>

        {/* Menu móvel */}
        {menuOpen ? (
          <div className="absolute inset-x-4 top-14 sm:top-16">
            <div className="glass-panel flex flex-col rounded-2xl p-2 md:hidden">
              {NAV_LINKS.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    scrollToId(link.id);
                  }}
                  className="flex min-h-11 items-center justify-between rounded-xl px-3 py-3 text-sm text-neutral-2 transition-colors hover:bg-white/8 hover:text-white active:bg-white/8"
                >
                  {link.label}
                  <ChevronDown className="size-3.5 -rotate-90" aria-hidden />
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </header>

      <main id="hero" className="relative z-10">
        {/* ---------- Hero cinematográfico ---------- */}
        <section
          className="mx-auto flex min-h-[100svh] w-full max-w-6xl flex-col items-center justify-center px-4 pb-16 pt-32 sm:pt-36"
          aria-label="Apresentação"
        >
          {/* Eyebrow */}
          <Reveal>
            <p
              className="mono flex max-w-full flex-wrap items-center justify-center gap-x-2.5 gap-y-1 rounded-full border border-white/10 bg-white/4 px-4 py-1.5 text-center text-[11px] tracking-[0.12em] text-neutral-2 sm:tracking-[0.22em]"
              role="doc-subtitle"
            >
              <span className="dot-pulse size-1.5 rounded-full bg-amber" aria-hidden />
              PLATAFORMA DE VENDAS DIGITAIS · ANGOLA
            </p>
          </Reveal>

          {/* H1 */}
          <Reveal delay={60} className="mt-6 w-full max-w-4xl">
            <h1 className="balance text-center text-[clamp(2.1rem,7.2vw,4rem)] font-semibold leading-[1.08] tracking-[-0.02em]">
              Vende produtos digitais{" "}
              <span className="rivo-gradient-text">em kwanzas</span>, sem barreiras
            </h1>
          </Reveal>

          {/* Sub */}
          <Reveal delay={120} className="mt-5 w-full max-w-2xl">
            <p className="text-pretty text-center text-[15px] leading-relaxed text-neutral-2 sm:text-[18px]">
              Checkout personalizável, métodos de pagamento de Angola prontos a usar e entrega
              automática. Tudo num único painel, rápido e feito para produtos digitais.
            </p>
          </Reveal>

          {/* Instalação (caption mono + chips) */}
          <Reveal delay={180} className="mt-8 w-full max-w-2xl">
            <div className="glass-panel mx-auto flex flex-col items-center gap-3 rounded-2xl px-4 py-3 sm:rounded-full sm:flex-row sm:justify-center">
              <span className="mono text-[11px] text-neutral-3">
                começa agora · <span className="text-white">3 dias grátis</span>
              </span>
              <span className="hidden h-4 w-px bg-white/10 sm:block" aria-hidden />
              <span className="flex flex-wrap items-center justify-center gap-1.5">
                {["SEM COMISSÃO", "EM KWANZAS", "ENTREGA AUTO"].map((chip) => (
                  <kbd
                    key={chip}
                    className="mono rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[10px] tracking-wider text-neutral-2"
                  >
                    {chip}
                  </kbd>
                ))}
              </span>
            </div>
          </Reveal>

          {/* CTAs */}
          <Reveal delay={240} className="mt-9 flex w-full flex-col items-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => navigate({ view: "auth" })}
              className="btn-keycap flex h-12 w-full items-center justify-center gap-2 px-7 text-[15px] sm:w-auto"
            >
              Começar a vender
              <ArrowRight className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => scrollToId("precos")}
              className="ghost-pill flex h-12 w-full items-center justify-center px-6 text-[15px] text-neutral-2 transition-colors hover:text-white sm:w-auto"
            >
              Ver preços
              <ChevronDown className="size-4" aria-hidden />
            </button>
          </Reveal>

          {/* Mockup: palette + badge flutuante */}
          <Reveal delay={320} className="relative mt-16 w-full sm:mt-20">
            <div className="flex justify-center">
              <PaletteMockup />
            </div>

            {/* Badge do produto (cartão flutuante) */}
            <div className="glass-panel absolute bottom-2 right-0 hidden w-60 rounded-xl p-3 lg:block xl:right-6">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-neutral-3">Encomenda #RIV2417</span>
                <span
                  className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                  style={{ background: "rgba(255,179,71,0.14)", color: "#ffb347" }}
                >
                  Pago
                </span>
              </div>
              <p className="mt-2 truncate text-sm font-medium">Ebook · Renderização 3D</p>
              <div className="mt-2 flex items-center justify-between text-[11px] text-neutral-2">
                <span>12 500 Kz</span>
                <span>PayPay</span>
              </div>
              <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/8">
                <div
                  className="blade-breathe h-full w-3/4 rounded-full"
                  style={{
                    background: "linear-gradient(90deg, #ff2f3a, #ff6b4a 55%, #ffb347)",
                  }}
                  aria-hidden
                />
              </div>
            </div>
          </Reveal>
        </section>

        {/* ---------- Como funciona ---------- */}
        <section
          id="como-funciona"
          className="relative mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-20 sm:py-28"
          aria-labelledby="como-funciona-title"
        >
          <Reveal>
            <p className="mono text-[11px] tracking-[0.22em] text-neutral-3">COMO FUNCIONA</p>
            <h2
              id="como-funciona-title"
              className="mt-3 max-w-2xl text-[clamp(1.7rem,4vw,2.5rem)] font-semibold leading-tight tracking-tight"
            >
              Da criação à entrega em quatro passos
            </h2>
          </Reveal>

          <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, index) => {
              const Icon = step.icon;
              return (
                <Reveal as="li" key={step.num} delay={index * 70}>
                  <article className="glass-panel group h-full rounded-2xl p-5 transition-transform duration-300 hover:-translate-y-1">
                    <div className="flex items-center justify-between">
                      <span className="flex size-10 items-center justify-center rounded-xl bg-white/6 text-neutral-2 transition-colors group-hover:text-amber">
                        <Icon className="size-5" aria-hidden />
                      </span>
                      <span className="mono text-xs text-neutral-3">{step.num}</span>
                    </div>
                    <h3 className="mt-4 text-[15px] font-semibold">{step.title}</h3>
                    <p className="mt-2 text-[13px] leading-relaxed text-neutral-2">{step.text}</p>
                  </article>
                </Reveal>
              );
            })}
          </ol>
        </section>

        {/* ---------- Funcionalidades ---------- */}
        <section
          id="funcionalidades"
          className="relative mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-20 sm:py-28"
          aria-labelledby="funcionalidades-title"
        >
          <Reveal>
            <p className="mono text-[11px] tracking-[0.22em] text-neutral-3">FUNCIONALIDADES</p>
            <h2
              id="funcionalidades-title"
              className="mt-3 max-w-2xl text-[clamp(1.7rem,4vw,2.5rem)] font-semibold leading-tight tracking-tight"
            >
              Tudo o que precisas para vender
            </h2>
          </Reveal>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((feature, index) => {
              const Icon = feature.icon;
              return (
                <Reveal key={feature.title} delay={(index % 4) * 60}>
                  <article className="glass-panel h-full rounded-2xl p-5 transition-colors duration-300 hover:border-white/16">
                    <Icon className="size-5 text-amber" aria-hidden />
                    <h3 className="mt-3 text-[15px] font-semibold">{feature.title}</h3>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-neutral-2">
                      {feature.text}
                    </p>
                  </article>
                </Reveal>
              );
            })}
          </div>
        </section>

        {/* ---------- Integrações ---------- */}
        <section
          id="integracoes"
          className="relative mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-20 sm:py-28"
          aria-labelledby="integracoes-title"
        >
          <Reveal>
            <p className="mono text-[11px] tracking-[0.22em] text-neutral-3">INTEGRAÇÕES</p>
            <h2
              id="integracoes-title"
              className="mt-3 max-w-2xl text-[clamp(1.7rem,4vw,2.5rem)] font-semibold leading-tight tracking-tight"
            >
              Métodos de Angola, já configurados
            </h2>
            <p className="mt-3 max-w-xl text-[15px] text-neutral-2">
              Os métodos já aparecem prontos: o produtor apenas coloca a sua referência de
              pagamento e começa a receber.
            </p>
          </Reveal>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {INTEGRATIONS.map((integration, index) => {
              const Icon = integration.icon;
              return (
                <Reveal key={integration.name} delay={(index % 4) * 60}>
                  <article className="glass-panel flex h-full items-start gap-3 rounded-2xl p-5 transition-colors duration-300 hover:border-white/16">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/6">
                      <Icon className="size-5 text-amber" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[14px] font-semibold leading-snug">{integration.name}</h3>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-neutral-2">
                        {integration.text}
                      </p>
                    </div>
                  </article>
                </Reveal>
              );
            })}
          </div>
        </section>

        {/* ---------- Preços ---------- */}
        <section
          id="precos"
          className="relative mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-20 sm:py-28"
          aria-labelledby="precos-title"
        >
          <Reveal>
            <p className="mono text-[11px] tracking-[0.22em] text-neutral-3">PREÇOS</p>
            <h2
              id="precos-title"
              className="mt-3 max-w-2xl text-[clamp(1.7rem,4vw,2.5rem)] font-semibold leading-tight tracking-tight"
            >
              Planos simples, sem comissões
            </h2>
          </Reveal>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PLANS.map((plan, index) => (
              <Reveal key={plan.name} delay={index * 70} className="h-full">
                <article
                  className={`relative flex h-full flex-col rounded-2xl p-5 ${
                    plan.featured
                      ? "border border-amber/40 bg-amber/5 shadow-glow"
                      : "glass-panel"
                  }`}
                >
                  {plan.featured ? (
                    <span
                      className="mono absolute right-4 top-4 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                      style={{ background: "rgba(255,179,71,0.16)", color: "#ffb347" }}
                    >
                      POPULAR
                    </span>
                  ) : null}
                  <h3 className="text-[15px] font-semibold">{plan.name}</h3>
                  <p className="mt-1 text-xs text-neutral-3">{plan.meta}</p>
                  <p className="mt-4 flex items-baseline gap-1">
                    <span
                      className={`text-[26px] font-bold tracking-tight ${
                        plan.price === "Grátis" ? "text-xl" : ""
                      }`}
                    >
                      {plan.price}
                    </span>
                    {plan.price !== "Grátis" ? (
                      <span className="text-xs text-neutral-3">{plan.period}</span>
                    ) : null}
                  </p>
                  <ul className="mt-4 flex-1 space-y-2">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2 text-[13px] text-neutral-2">
                        <Check className="mt-0.5 size-3.5 shrink-0 text-amber" aria-hidden />
                        {feature}
                      </li>
                    ))}
                    {plan.excluded?.map((feature) => (
                      <li
                        key={feature}
                        className="flex items-start gap-2 text-[13px] text-neutral-3 line-through decoration-white/30"
                      >
                        <X className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                        {feature}
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => navigate({ view: "auth", plan: plan.id })}
                    className={`mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-transform hover:scale-[1.02] active:scale-[0.98] ${
                      plan.featured ? "bg-amber text-canvas" : "bg-white/8 text-white hover:bg-white/14"
                    }`}
                  >
                    {plan.cta}
                    <ArrowRight className="size-4" aria-hidden />
                  </button>
                </article>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ---------- CTA final ---------- */}
        <section
          className="relative mx-auto w-full max-w-6xl px-4 pb-24 pt-8"
          aria-label="Começar agora"
        >
          <Reveal>
            <div
              className="relative overflow-hidden rounded-3xl px-6 py-14 text-center sm:px-12 sm:py-20"
              style={{
                background:
                  "linear-gradient(140deg, rgba(255,47,58,0.14), rgba(255,107,74,0.1) 45%, rgba(255,179,71,0.08))",
                border: "1px solid rgba(255,107,74,0.22)",
              }}
            >
              <div
                className="blade-breathe pointer-events-none absolute inset-x-0 top-0 h-px"
                style={{
                  background:
                    "linear-gradient(90deg, transparent, #ff6b4a 40%, #ffb347 70%, transparent)",
                }}
                aria-hidden
              />
              <h2 className="balance mx-auto max-w-2xl text-[clamp(1.8rem,4.5vw,2.75rem)] font-semibold leading-tight tracking-tight">
                Começa hoje a vender em kwanzas
              </h2>
              <p className="mx-auto mt-4 max-w-lg text-[15px] text-neutral-2">
                Cria a tua conta, publica o primeiro produto em minutos e recebe pagamentos por
                referência dos métodos que os angolanos já usam.
              </p>
              <div className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={() => navigate({ view: "auth" })}
                  className="btn-keycap flex h-12 w-full items-center justify-center gap-2 px-8 text-[15px] sm:w-auto"
                >
                  Criar conta grátis
                  <ArrowRight className="size-4" aria-hidden />
                </button>
                <span className="mono text-[11px] text-neutral-3">
                  3 DIAS GRÁTIS · SEM COMISSÃO
                </span>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      {/* ---------- Footer ---------- */}
      <footer className="relative z-10 mt-auto border-t border-white/8 bg-canvas/60 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-3 px-4 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:flex-row">
          <div className="flex items-center gap-2">
            <span
              className="flex size-6 items-center justify-center rounded-md text-[11px] font-extrabold"
              style={{
                background: "linear-gradient(135deg, #ffb347, #ff6b4a 55%, #ff2f3a)",
                color: "#1a0505",
              }}
              aria-hidden
            >
              R
            </span>
            <span className="text-sm font-bold tracking-tight">RIVO</span>
            <span className="text-xs text-neutral-3">· Compre • Aprenda • Cresça</span>
          </div>
          <p className="mono text-[11px] text-neutral-3">
            Feito para Angola · Pagamentos por referência
          </p>
        </div>
      </footer>
    </div>
  );
}
