"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Loader2,
  ShieldCheck,
  Smartphone,
  Zap,
} from "lucide-react";
import { api, goBackSmart, navigate, useViewParams } from "@/lib/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";

type AuthTab = "login" | "register";
type LoadingAction = "login" | "register" | null;

const HIGHLIGHTS = [
  { icon: ShieldCheck, label: "0% de comissão sobre as vendas" },
  { icon: Smartphone, label: "PayPay e Unitel Money já configurados no checkout" },
  { icon: Zap, label: "Do produto ao link de pagamento em minutos" },
];

// Planos válidos para pré-seleção (vindo dos cartões de Preços da landing)
const VALID_PLANS = ["TRIAL", "STARTER", "PRO", "BUSINESS"] as const;
type ValidPlan = (typeof VALID_PLANS)[number];

const PLAN_LABELS: Record<ValidPlan, string> = {
  TRIAL: "Teste gratuito",
  STARTER: "Starter",
  PRO: "Pro",
  BUSINESS: "Business",
};

export function AuthView() {
  const { toast } = useToast();
  const { plan } = useViewParams();
  const [loading, setLoading] = useState<LoadingAction>(null);

  // Plano pré-selecionado na landing (Preços). Valores desconhecidos são ignorados.
  const selectedPlan = VALID_PLANS.find((p) => p === plan) ?? null;

  // Com plano pré-selecionado, abre diretamente no registo (o CTA dos preços
  // é "Criar conta e escolher X"). Em efeito porque os params só existem após
  // a hidratação (useViewParams devolve "" no snapshot do servidor).
  const [activeTab, setActiveTab] = useState<AuthTab>("login");
  useEffect(() => {
    if (selectedPlan) setActiveTab("register");
  }, [selectedPlan]);

  // Login
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Registro
  const [regName, setRegName] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");

  // Sincroniza a tab com ?tab= da URL (sem usar useViewParams)
  useEffect(() => {
    const sync = () => {
      const tab = new URLSearchParams(window.location.search).get("tab");
      setActiveTab(tab === "register" ? "register" : "login");
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading("login");
    try {
      await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      toast({
        title: "Sessão iniciada",
        description: "Bem-vindo de volta à RIVO.",
      });
      navigate({ view: "producer", tab: "overview" });
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Não foi possível entrar",
        description:
          error instanceof Error
            ? error.message
            : "Verifica o teu email e palavra-passe e tenta novamente.",
      });
    } finally {
      setLoading(null);
    }
  }

  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading("register");
    try {
      await api("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          name: regName,
          email: regEmail,
          password: regPassword,
          phone: regPhone,
        }),
      });

      // Ativa o plano pré-selecionado (exceto TRIAL, que já é o padrão do registo).
      // Falha silenciosamente: o registo continua mesmo que a ativação do plano falhe.
      if (selectedPlan && selectedPlan !== "TRIAL") {
        try {
          await api("/api/subscription", {
            method: "POST",
            body: JSON.stringify({ plan: selectedPlan }),
          });
        } catch {
          // O utilizador pode ativar o plano mais tarde na aba Assinatura.
        }
      }

      toast({
        title: "Conta criada com sucesso",
        description: "Já tens 3 dias gratuitos para experimentar a RIVO.",
      });
      navigate({ view: "producer", tab: "overview" });
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Não foi possível criar a conta",
        description:
          error instanceof Error
            ? error.message
            : "Verifica os teus dados e tenta novamente.",
      });
    } finally {
      setLoading(null);
    }
  }

  function handleForgotPassword() {
    toast({
      title: "Recuperação de acesso",
      description: "Suporte: envia email para suporte@rivo.ao",
    });
  }

  return (
    <div className="flex min-h-svh w-full">
      {/* ---------- Coluna esquerda: formulário ---------- */}
      <div className="flex w-full flex-col p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-8 sm:pb-[max(2rem,env(safe-area-inset-bottom))] lg:w-[55%]">
        <header>
          <button
            onClick={() => navigate({ view: "landing" })}
            aria-label="Ir para o início"
            className="flex items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <img src="/rivo-logo.svg" alt="RIVO" className="h-8 w-auto" />
          </button>
        </header>

        <main className="flex flex-1 items-center justify-center py-10">
          <motion.div
            className="w-full max-w-md"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: "easeOut" }}
          >
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-primary">
              RIVO Angola
            </p>
            <h1 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl">
              {activeTab === "login"
                ? "Entra no teu espaço RIVO."
                : "A tua próxima venda começa aqui."}
            </h1>
            <p className="mt-3 text-muted-foreground">
              Gere os teus produtos digitais, vendas e pagamentos.
            </p>

            <Card className="mt-8">
              <CardContent>
                <div
                  role="tablist"
                  aria-label="Entrar ou criar conta"
                  className="grid w-full grid-cols-2 rounded-lg bg-muted p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "login"}
                    onClick={() => setActiveTab("login")}
                    className={`h-11 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${
                      activeTab === "login"
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Entrar
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "register"}
                    onClick={() => setActiveTab("register")}
                    className={`h-11 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${
                      activeTab === "register"
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Criar conta
                  </button>
                </div>

                {/* ---------- Plano pré-selecionado (vindo dos Preços) ---------- */}
                {activeTab === "register" && selectedPlan ? (
                  <p
                    role="status"
                    className="mt-3 flex items-center gap-2 rounded-lg border border-amber/30 bg-amber/10 px-3 py-2 text-xs font-medium text-amber"
                  >
                    <span className="size-1.5 shrink-0 rounded-full bg-amber" aria-hidden />
                    Plano selecionado: {PLAN_LABELS[selectedPlan]}
                  </p>
                ) : null}

                {/* ---------- Painel Entrar ---------- */}
                {activeTab === "login" && (
                  <div className="mt-4">
                    <form onSubmit={handleLogin} className="space-y-4">
                      <div className="space-y-2">
                        <Label htmlFor="login-email">Email</Label>
                        <Input
                          id="login-email"
                          type="email"
                          placeholder="teu@email.ao"
                          autoComplete="email"
                          required
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          className="h-11"
                        />
                      </div>
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Label htmlFor="login-password">Palavra-passe</Label>
                          <button
                            type="button"
                            onClick={handleForgotPassword}
                            className="inline-block py-2 text-sm text-primary transition-colors hover:underline"
                          >
                            Esqueceste a palavra-passe?
                          </button>
                        </div>
                        <Input
                          id="login-password"
                          type="password"
                          placeholder="A tua palavra-passe"
                          autoComplete="current-password"
                          required
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          className="h-11"
                        />
                      </div>
                      <Button
                        type="submit"
                        className="h-12 w-full"
                        disabled={loading !== null}
                      >
                        {loading === "login" && (
                          <Loader2 className="animate-spin" aria-hidden />
                        )}
                        Entrar
                        <ArrowRight />
                      </Button>
                    </form>
                  </div>
                )}

                {/* ---------- Painel Criar conta ---------- */}
                {activeTab === "register" && (
                  <div className="mt-4">
                    <form onSubmit={handleRegister} className="space-y-4">
                      <div className="space-y-2">
                        <Label htmlFor="register-name">Nome completo</Label>
                        <Input
                          id="register-name"
                          placeholder="O teu nome"
                          autoComplete="name"
                          required
                          value={regName}
                          onChange={(e) => setRegName(e.target.value)}
                          className="h-11"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="register-phone">
                          Telefone / WhatsApp
                        </Label>
                        <Input
                          id="register-phone"
                          type="tel"
                          placeholder="+244 9xx xxx xxx"
                          autoComplete="tel"
                          required
                          value={regPhone}
                          onChange={(e) => setRegPhone(e.target.value)}
                          className="h-11"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="register-email">Email</Label>
                        <Input
                          id="register-email"
                          type="email"
                          placeholder="teu@email.ao"
                          autoComplete="email"
                          required
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                          className="h-11"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="register-password">Palavra-passe</Label>
                        <Input
                          id="register-password"
                          type="password"
                          placeholder="Cria uma palavra-passe forte"
                          autoComplete="new-password"
                          minLength={8}
                          required
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          className="h-11"
                        />
                        <p className="text-xs text-muted-foreground">
                          Mínimo 8 caracteres, com números e símbolos
                        </p>
                      </div>
                      <Button
                        type="submit"
                        className="h-12 w-full"
                        disabled={loading !== null}
                      >
                        {loading === "register" && (
                          <Loader2 className="animate-spin" aria-hidden />
                        )}
                        Criar conta
                        <ArrowRight />
                      </Button>
                    </form>
                  </div>
                )}
              </CardContent>
            </Card>
          </motion.div>
        </main>

        <footer>
          <Button
            variant="ghost"
            size="lg"
            onClick={goBackSmart}
            className="h-12 text-muted-foreground"
          >
            <ArrowLeft />
            Voltar
          </Button>
        </footer>
      </div>

      {/* ---------- Coluna direita: apresentação ---------- */}
      <aside
        aria-hidden
        className="relative hidden w-[45%] overflow-hidden border-l lg:flex"
      >
        <div className="absolute inset-0 bg-gradient-to-b from-primary/10 via-transparent to-primary/5" />
        <div className="absolute -top-24 -right-24 size-96 rounded-full bg-primary/20 blur-[110px]" />
        <div className="absolute bottom-0 -left-24 size-80 rounded-full bg-primary/10 blur-[100px]" />
        <div
          className="absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              "radial-gradient(rgba(255, 179, 71, 0.10) 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
        />

        <div className="relative z-10 flex flex-col justify-center gap-10 p-12">
          <div>
            <h2 className="font-display text-4xl font-bold leading-tight xl:text-5xl">
              Cria. Partilha.
              <br />
              <span className="rivo-gradient-text">Cresce.</span>
            </h2>
            <p className="mt-4 max-w-sm text-muted-foreground">
              A plataforma para vender produtos digitais em Angola.
            </p>
          </div>

          <ul className="flex flex-col gap-3">
            {HIGHLIGHTS.map((highlight) => (
              <li
                key={highlight.label}
                className="flex items-center gap-3 rounded-xl border bg-card/60 px-4 py-3 backdrop-blur"
              >
                <span className="rounded-lg bg-primary/10 p-2 text-primary">
                  <highlight.icon className="size-4" />
                </span>
                <span className="text-sm font-medium">{highlight.label}</span>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
