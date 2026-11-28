"use client";

// ============ RIVO — Área de membros (consumo de cursos) ============

import { useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  FileQuestion,
  FileText,
  GraduationCap,
  Loader2,
  Lock,
  PlayCircle,
  Receipt,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { api, goBackSmart, navigate } from "@/lib/client";
import type { CheckoutData, CourseModule } from "@/lib/types";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

// ============ Constantes e tipos ============

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const LESSON_META: Record<string, { label: string; icon: LucideIcon }> = {
  VIDEO: { label: "Vídeo", icon: PlayCircle },
  TEXT: { label: "Texto", icon: FileText },
  PDF: { label: "Documento", icon: Receipt },
};

interface MembersProduct {
  name: string;
  description: string;
  modules: CourseModule[];
}

type Stage = "gate" | "denied" | "ready" | "notFound";

interface ActiveLessonInfo {
  module: CourseModule;
  lesson: CourseModule["lessons"][number];
  lessonIndex: number;
  moduleIndex: number;
}

// Cuid do Prisma: "c" + ~24 caracteres alfanuméricos. Slug: normalmente tem "-" ou não tem esse formato.
function isSlugLike(value: string): boolean {
  if (value.includes("-")) return true;
  return !/^c[a-z0-9]{20,32}$/i.test(value);
}

function fetchMembers(productId: string, email: string) {
  const query = `productId=${encodeURIComponent(productId)}&email=${encodeURIComponent(email)}`;
  return api<{ product: MembersProduct }>(`/api/members?${query}`);
}

// Encontra a lição ativa (módulo + índice) a partir do id selecionado
function findActiveLesson(
  product: MembersProduct | null,
  activeLessonId: string | null
): ActiveLessonInfo | null {
  if (!product || !activeLessonId) return null;
  for (let mi = 0; mi < product.modules.length; mi++) {
    const mod = product.modules[mi];
    const li = mod.lessons.findIndex((l) => l.id === activeLessonId);
    if (li >= 0) {
      return { module: mod, lesson: mod.lessons[li], lessonIndex: li, moduleIndex: mi };
    }
  }
  return null;
}

export function MembersView(props: { productId?: string }) {
  const productId = props.productId;
  const { toast } = useToast();

  const [stage, setStage] = useState<Stage>(productId ? "gate" : "notFound");
  const [email, setEmail] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [product, setProduct] = useState<MembersProduct | null>(null);
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);

  const active = findActiveLesson(product, activeLessonId);

  function applyProduct(next: MembersProduct) {
    const firstLesson = next.modules?.[0]?.lessons?.[0] ?? null;
    setProduct(next);
    setActiveLessonId(firstLesson ? firstLesson.id : null);
    setStage("ready");
    setVerifying(false);
    toast({
      title: "Acesso confirmado",
      description: "Bom estudo! Seleciona uma lição para começar.",
    });
  }

  function denyWith(error: unknown, fallback: string) {
    setGateError(error instanceof Error && error.message ? error.message : fallback);
    setStage("denied");
    setVerifying(false);
  }

  // ---- Verificação de acesso (resolve slug OU id de produto) ----
  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!productId || verifying) return;

    const value = email.trim();
    if (!EMAIL_REGEX.test(value)) {
      toast({
        variant: "destructive",
        title: "Email inválido",
        description: "Insere o email que usaste na compra.",
      });
      return;
    }

    setVerifying(true);
    setGateError(null);

    // 1. Tentativa direta (productId já é o id real)
    try {
      const res = await fetchMembers(productId, value);
      applyProduct(res.product);
      return;
    } catch {
      // continua — pode ser um slug que precisa de resolução
    }

    // 2. Se parece um slug, resolve via checkout público e tenta com o id real
    if (isSlugLike(productId)) {
      try {
        const checkout = await api<{ data: CheckoutData }>(
          `/api/checkout/${encodeURIComponent(productId)}`
        );
        const res = await fetchMembers(checkout.data.product.id, value);
        applyProduct(res.product);
        return;
      } catch (error) {
        denyWith(error, "Confirma o pagamento primeiro ou usa o email usado na compra.");
        return;
      }
    }

    // 3. Falhou direto com um id — sem acesso
    denyWith(null, "Confirma o pagamento primeiro ou usa o email usado na compra.");
  }

  // ---- Render ----
  return (
    <div className="flex min-h-screen flex-col pb-[env(safe-area-inset-bottom)]">
      {/* Header fino */}
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-2 px-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={goBackSmart}
            aria-label="Voltar"
            className="size-11 shrink-0"
          >
            <ArrowLeft className="size-5" />
          </Button>
          <img src="/rivo-logo.svg" alt="RIVO" className="h-7 w-auto shrink-0" />
          {stage === "ready" && product && (
            <span className="ml-auto truncate pl-4 text-sm font-medium text-muted-foreground">
              {product.name}
            </span>
          )}
        </div>
      </header>

      <main className="flex-1">
        {/* ---------- Gate: email ---------- */}
        {stage === "gate" && (
          <div className="flex min-h-[70vh] items-center justify-center p-4">
            <motion.div
              className="w-full max-w-md"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: "easeOut" }}
            >
              <Card>
                <CardContent className="space-y-5 py-8">
                  <div className="flex flex-col items-center gap-3 text-center">
                    <span className="flex size-12 items-center justify-center rounded-full bg-primary/10">
                      <GraduationCap className="size-6 text-primary" />
                    </span>
                    <h1 className="font-display text-2xl font-bold">Acesso ao produto</h1>
                    <p className="text-sm text-muted-foreground">
                      Insere o email que usaste na compra para verificar o teu acesso.
                    </p>
                  </div>
                  <form onSubmit={handleVerify} className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="members-email">Email</Label>
                      <Input
                        id="members-email"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        placeholder="oteu@email.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="h-11"
                      />
                    </div>
                    <Button type="submit" disabled={verifying} className="h-12 w-full text-base">
                      {verifying && <Loader2 className="size-4 animate-spin" />}
                      Verificar acesso
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </motion.div>
          </div>
        )}

        {/* ---------- Sem acesso ---------- */}
        {stage === "denied" && (
          <div className="flex min-h-[70vh] items-center justify-center p-4">
            <motion.div
              className="w-full max-w-md"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: "easeOut" }}
            >
              <Card className="text-center">
                <CardContent className="space-y-4 py-10">
                  <Lock className="mx-auto size-12 text-muted-foreground" />
                  <h1 className="font-display text-xl font-bold">
                    Ainda não tens acesso a este produto
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    {gateError ?? "Confirma o pagamento primeiro ou usa o email usado na compra."}
                  </p>
                  <div className="flex flex-col justify-center gap-2 sm:flex-row">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setEmail("");
                        setGateError(null);
                        setStage("gate");
                      }}
                    >
                      Tentar outro email
                    </Button>
                    <Button variant="ghost" onClick={goBackSmart}>
                      Voltar
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          </div>
        )}

        {/* ---------- Produto indisponível ---------- */}
        {stage === "notFound" && (
          <div className="flex min-h-[70vh] items-center justify-center p-4">
            <motion.div
              className="w-full max-w-md"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: "easeOut" }}
            >
              <Card className="text-center">
                <CardContent className="space-y-4 py-10">
                  <FileQuestion className="mx-auto size-12 text-muted-foreground" />
                  <h1 className="font-display text-xl font-bold">Produto não encontrado</h1>
                  <p className="text-sm text-muted-foreground">
                    Não foi possível identificar o produto deste acesso.
                  </p>
                  <Button onClick={goBackSmart}>
                    Voltar
                  </Button>
                </CardContent>
              </Card>
            </motion.div>
          </div>
        )}

        {/* ---------- Player de curso ---------- */}
        {stage === "ready" && product && (
          <div className="mx-auto w-full max-w-6xl p-4 md:p-8">
            <div className="grid gap-6 md:grid-cols-3">
              {/* Sidebar de módulos (no mobile fica ABAIXO das lições: order-2;
                  no desktop volta à coluna esquerda: md:order-1) */}
              <aside className="order-2 md:col-span-1 md:order-1">
                <Card className="py-4">
                  <CardContent className="max-h-none space-y-5 px-4 md:max-h-[70vh] md:overflow-y-auto">
                    {product.modules.length === 0 ? (
                      <p className="px-1 py-4 text-sm text-muted-foreground">
                        Este produto ainda não tem conteúdo publicado.
                      </p>
                    ) : (
                      product.modules.map((module, moduleIndex) => (
                        <div key={module.id}>
                          <h2 className="px-1 text-sm font-semibold">
                            Módulo {moduleIndex + 1} · {module.title}
                          </h2>
                          <div className="mt-2 flex gap-2 overflow-x-auto pb-1 md:flex-col md:overflow-visible md:pb-0">
                            {module.lessons.map((lesson, lessonIndex) => {
                              const meta = LESSON_META[lesson.type] ?? LESSON_META.TEXT;
                              const Icon = meta.icon;
                              const isActive = lesson.id === activeLessonId;
                              return (
                                <button
                                  key={lesson.id}
                                  type="button"
                                  onClick={() => setActiveLessonId(lesson.id)}
                                  aria-current={isActive ? "page" : undefined}
                                  className={cn(
                                    "flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-left text-sm transition-colors md:whitespace-normal",
                                    isActive
                                      ? "bg-accent font-medium text-accent-foreground"
                                      : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                                  )}
                                >
                                  <Icon
                                    className={cn(
                                      "size-4 shrink-0",
                                      isActive ? "text-primary" : "text-muted-foreground"
                                    )}
                                  />
                                  <span className="max-w-full sm:max-w-[240px] sm:truncate">
                                    {lessonIndex + 1}. {lesson.title}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </aside>

              {/* Painel da lição (no mobile vem primeiro: order-1) */}
              <section className="order-1 md:col-span-2 md:order-2">
                <Card>
                  <CardContent className="px-6">
                    <AnimatePresence mode="wait">
                      {active ? (
                        <motion.div
                          key={active.lesson.id}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.25, ease: "easeOut" }}
                        >
                          <p className="text-xs text-muted-foreground">
                            {active.module.title} · Lição {active.lessonIndex + 1}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-3">
                            <h1 className="font-display text-xl font-bold md:text-2xl">
                              {active.lesson.title}
                            </h1>
                            <Badge variant="secondary">
                              {(LESSON_META[active.lesson.type] ?? LESSON_META.TEXT).label}
                            </Badge>
                          </div>

                          {active.lesson.type === "VIDEO" && (
                            <>
                              <div className="relative mt-4 flex aspect-video w-full items-center justify-center overflow-hidden rounded-lg border border-border bg-gradient-to-br from-primary/20 via-transparent to-transparent">
                                <div className="flex flex-col items-center gap-3">
                                  <PlayCircle className="size-16 text-primary" />
                                  <p className="text-xs text-muted-foreground">
                                    Vídeo disponível na versão completa
                                  </p>
                                </div>
                              </div>
                              {active.lesson.content && (
                                <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                                  {active.lesson.content}
                                </p>
                              )}
                            </>
                          )}

                          {active.lesson.type === "PDF" && (
                            <>
                              <div className="mt-4 flex items-center gap-4 rounded-lg bg-secondary p-4">
                                <FileText className="size-8 shrink-0 text-primary" />
                                <div>
                                  <p className="text-sm font-medium">Documento da aula</p>
                                  <p className="mt-0.5 text-xs text-muted-foreground">
                                    Conteúdo em formato PDF.
                                  </p>
                                </div>
                              </div>
                              {active.lesson.content && (
                                <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                                  {active.lesson.content}
                                </p>
                              )}
                            </>
                          )}

                          {active.lesson.type !== "VIDEO" && active.lesson.type !== "PDF" && (
                            <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-foreground/90">
                              {active.lesson.content}
                            </p>
                          )}
                        </motion.div>
                      ) : (
                        <motion.div
                          key="empty"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          className="flex min-h-[280px] flex-col items-center justify-center gap-3 text-center"
                        >
                          <FileText className="size-10 text-muted-foreground" />
                          <p className="text-sm text-muted-foreground">
                            Este produto ainda não tem lições publicadas.
                          </p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </CardContent>
                </Card>
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
