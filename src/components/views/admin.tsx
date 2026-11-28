"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  BadgeCheck,
  CircleDollarSign,
  FileText,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  Store,
  Wallet,
} from "lucide-react";
import {
  api,
  fmtDate,
  fmtDateTime,
  formatKz,
  goBackSmart,
  navigate,
  ORDER_STATUS_LABEL,
} from "@/lib/client";
import { PAYMENT_METHOD_ICONS, paymentLabel } from "@/lib/payment-catalog";
import type { AuditLog, Order } from "@/lib/types";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
// ============ Tipos locais ============
interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: string;
  plan: string;
}
interface AdminStats {
  sellers: number;
  orders: number;
  paidOrders: number;
  revenue: number;
  products: number;
  recentSellers: {
    id: string;
    name: string;
    email: string;
    plan: string;
    createdAt: string;
    orders: number;
  }[];
}
interface AdminSeller {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  plan: string;
  planExpiresAt: string | null;
  createdAt: string;
  products: number;
  orders: number;
}
interface AdminOrder extends Order {
  owner?: { id: string; name: string; email: string };
}
// ============ Constantes ============
const ADMIN_NAV: { tab: string; label: string; icon: LucideIcon }[] = [
  { tab: "overview", label: "Visão geral", icon: LayoutDashboard },
  { tab: "sellers", label: "Vendedores", icon: Store },
  { tab: "orders", label: "Encomendas", icon: ShoppingCart },
  { tab: "audit", label: "Auditoria", icon: FileText },
];
const PLAN_LABEL: Record<string, string> = {
  TRIAL: "Trial",
  STARTER: "Starter",
  PRO: "Pro",
  BUSINESS: "Business",
};
// ============ Helpers ============
function planLabel(plan: string): string {
  return PLAN_LABEL[plan] ?? plan;
}
function initials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => (part[0] ?? "").toUpperCase())
      .join("") || "?"
  );
}
function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Erro inesperado";
}
// ============ Blocos visuais ============
function PageHeader({
  title,
  sub,
  children,
}: {
  title: string;
  sub?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight">{title}</h1>
        {sub ? <p className="mt-1 text-sm text-muted-foreground">{sub}</p> : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  );
}
function StatCard({
  icon: Icon,
  label,
  value,
  iconClassName,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  iconClassName?: string;
}) {
  return (
    <Card className="gap-2 py-5">
      <CardContent className="flex items-start justify-between gap-2 px-5">
        <div className="min-w-0">
          <p className="truncate text-sm text-muted-foreground">{label}</p>
          <p className="mt-1 truncate font-display text-2xl font-semibold">{value}</p>
        </div>
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary">
          <Icon className={`size-4 ${iconClassName ?? "text-muted-foreground"}`} />
        </div>
      </CardContent>
    </Card>
  );
}
function OrderStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    PAID: "border-primary/30 bg-primary/15 text-primary",
    IN_REVIEW: "border-amber-500/30 bg-amber-500/15 text-amber-400",
    AWAITING_PAYMENT: "border-transparent bg-secondary text-secondary-foreground",
    REJECTED: "border-destructive/30 bg-destructive/15 text-destructive",
  };
  return (
    <Badge variant="outline" className={styles[status] ?? ""}>
      {ORDER_STATUS_LABEL[status] ?? status}
    </Badge>
  );
}
function MethodBadge({ method }: { method: string }) {
  const MethodIcon = PAYMENT_METHOD_ICONS[method] ?? Wallet;
  return (
    <Badge variant="outline">
      <MethodIcon />
      {paymentLabel(method)}
    </Badge>
  );
}
function PlanBadge({ plan }: { plan: string }) {
  return (
    <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary">
      {planLabel(plan)}
    </Badge>
  );
}
function AdminLoading() {
  return (
    <div className="flex min-h-screen">
      <div className="hidden w-60 flex-col gap-3 border-r bg-sidebar p-4 md:flex">
        <Skeleton className="h-7 w-28" />
        <div className="mt-4 space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      </div>
      <div className="flex-1 p-4 md:p-8">
        <Skeleton className="h-8 w-56" />
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <Skeleton className="mt-6 h-72 w-full rounded-xl" />
      </div>
    </div>
  );
}
// ============ View principal do admin ============
export function AdminView({ tab }: { tab?: string }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [authState, setAuthState] = useState<"loading" | "guest" | "restricted" | "authed">(
    "loading"
  );
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await api<{ user: AdminUser }>("/api/auth/me");
        if (cancelled) return;
        if (data.user.role !== "ADMIN") {
          setAuthState("restricted");
          return;
        }
        setUser(data.user);
        setAuthState("authed");
      } catch {
        if (!cancelled) setAuthState("guest");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  async function handleLogout() {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {
      // Mesmo se falhar, sai para a landing.
    }
    navigate({ view: "landing" });
  }
  const activeTab = tab || "overview";
  if (authState === "loading") return <AdminLoading />;
  if (authState === "guest" || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <Card className="w-full max-w-md text-center">
          <CardContent className="flex flex-col items-center gap-4 pt-2">
            <div className="flex size-14 items-center justify-center rounded-full bg-secondary">
              <Lock className="size-6 text-primary" />
            </div>
            <div>
              <p className="font-display text-xl font-semibold">Precisas de entrar</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Inicia sessão com uma conta de administrador para acederes a esta área.
              </p>
            </div>
            <Button onClick={() => navigate({ view: "auth", tab: "login" })}>Entrar</Button>
          </CardContent>
        </Card>
      </div>
    );
  }
  if (authState === "restricted") {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <Card className="w-full max-w-md text-center">
          <CardContent className="flex flex-col items-center gap-4 pt-2">
            <div className="flex size-14 items-center justify-center rounded-full bg-destructive/15">
              <ShieldAlert className="size-6 text-destructive" />
            </div>
            <div>
              <p className="font-display text-xl font-semibold">Acesso restrito</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Esta área é exclusiva para administradores.
              </p>
            </div>
            <Button variant="outline" onClick={goBackSmart}>
              Voltar
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }
  function renderPanel() {
    switch (activeTab) {
      case "sellers":
        return <SellersPanel />;
      case "orders":
        return <AdminOrdersPanel />;
      case "audit":
        return <AuditPanel />;
      default:
        return <AdminOverviewPanel />;
    }
  }
  const sidebar = (
    <AdminSidebar
      user={user}
      active={activeTab}
      onNavigate={() => setMenuOpen(false)}
      onLogout={handleLogout}
    />
  );
  return (
    <div className="min-h-screen">
      {/* Header mobile */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-sidebar px-4 md:hidden">
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Abrir menu">
              <Menu className="size-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 border-r bg-sidebar p-0">
            <SheetHeader className="border-b p-4">
              <SheetTitle className="flex items-center gap-2">
                <img src="/rivo-icon.svg" alt="RIVO" className="h-7 w-7" />
                <span className="font-display font-semibold">RIVO Admin</span>
              </SheetTitle>
            </SheetHeader>
            <AdminSidebar
              user={user}
              active={activeTab}
              onNavigate={() => setMenuOpen(false)}
              onLogout={handleLogout}
              showLogo={false}
            />
          </SheetContent>
        </Sheet>
        <div className="flex items-center gap-2">
          <img src="/rivo-icon.svg" alt="RIVO" className="h-7 w-7" />
          <span className="font-display font-semibold">RIVO Admin</span>
        </div>
        <Badge variant="default" className="ml-auto">
          ADMIN
        </Badge>
      </header>
      <div className="flex">
        {/* Sidebar desktop */}
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r bg-sidebar p-4 md:flex">
          {sidebar}
        </aside>
        {/* Conteúdo */}
        <main className="min-w-0 flex-1 p-4 md:p-8">
          <div className="mx-auto w-full max-w-6xl">{renderPanel()}</div>
        </main>
      </div>
    </div>
  );
}
// ============ Sidebar ============
function AdminSidebar({
  user,
  active,
  onNavigate,
  onLogout,
  showLogo = true,
}: {
  user: AdminUser;
  active: string;
  onNavigate: () => void;
  onLogout: () => void;
  showLogo?: boolean;
}) {
  return (
    <div className="flex flex-1 flex-col gap-4">
      {showLogo ? (
        <button
          type="button"
          onClick={() => {
            onNavigate();
            navigate({ view: "landing" });
          }}
          className="flex w-fit cursor-pointer items-center gap-2"
          aria-label="Ir para a página inicial"
        >
          <img src="/rivo-icon.svg" alt="RIVO" className="h-7 w-7" />
          <span className="font-display font-semibold">RIVO Admin</span>
        </button>
      ) : null}
      <nav className="flex flex-col gap-1">
        {ADMIN_NAV.map((item) => {
          const isActive = active === item.tab;
          return (
            <Button
              key={item.tab}
              variant="ghost"
              className={`w-full justify-start gap-3 px-3 ${
                isActive ? "bg-accent text-accent-foreground hover:bg-accent" : "text-muted-foreground"
              }`}
              onClick={() => {
                onNavigate();
                navigate({ view: "admin", tab: item.tab });
              }}
            >
              <item.icon className="size-4" />
              {item.label}
            </Button>
          );
        })}
      </nav>
      <div className="mt-auto">
        <div className="flex items-center gap-2 rounded-lg border bg-card p-2">
          <Avatar className="size-8">
            <AvatarFallback className="text-xs">{initials(user.name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-sm font-medium">{user.name}</p>
              <ShieldCheck className="size-3.5 shrink-0 text-primary" />
            </div>
            <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="size-8 shrink-0"
            onClick={onLogout}
            aria-label="Terminar sessão"
          >
            <LogOut className="size-4" />
          </Button>
        </div>
        <Badge variant="default" className="mt-2 w-full justify-center">
          ADMIN
        </Badge>
      </div>
    </div>
  );
}
// ============ Painel: Visão geral ============
function AdminOverviewPanel() {
  const { toast } = useToast();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await api<{ stats: AdminStats }>("/api/admin/stats");
        if (!cancelled) setStats(data.stats);
      } catch (error) {
        if (!cancelled) {
          toast({
            variant: "destructive",
            title: "Erro ao carregar estatísticas",
            description: getErrorMessage(error),
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <div>
      <PageHeader title="Visão geral" sub="Métricas globais da plataforma RIVO." />
      {loading ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-28 rounded-xl" />
            ))}
          </div>
          <Skeleton className="mt-4 h-72 w-full rounded-xl" />
        </>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              icon={Store}
              label="Vendedores"
              value={formatKz(stats?.sellers ?? 0)}
              iconClassName="text-primary"
            />
            <StatCard
              icon={ShoppingCart}
              label="Encomendas"
              value={formatKz(stats?.orders ?? 0)}
            />
            <StatCard
              icon={BadgeCheck}
              label="Pagas"
              value={formatKz(stats?.paidOrders ?? 0)}
              iconClassName="text-primary"
            />
            <StatCard
              icon={CircleDollarSign}
              label="Receita total"
              value={`${formatKz(stats?.revenue ?? 0)} Kz`}
              iconClassName="text-primary"
            />
          </div>
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <div>
                <CardTitle className="font-display text-base">Novos vendedores</CardTitle>
                <CardDescription>Os 5 registos mais recentes na plataforma.</CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate({ view: "admin", tab: "sellers" })}
              >
                Ver todos
              </Button>
            </CardHeader>
            <CardContent>
              {!stats || stats.recentSellers.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Ainda não há vendedores registados.
                </p>
              ) : (
                <div className="divide-y">
                  {stats.recentSellers.map((seller) => (
                    <div
                      key={seller.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{seller.name}</p>
                        <p className="truncate text-xs text-muted-foreground">{seller.email}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <PlanBadge plan={seller.plan} />
                        <span className="whitespace-nowrap text-xs text-muted-foreground">
                          {seller.orders} encomenda{seller.orders === 1 ? "" : "s"}
                        </span>
                        <span className="whitespace-nowrap text-xs text-muted-foreground">
                          {fmtDate(seller.createdAt)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
// ============ Painel: Vendedores ============
function SellersPanel() {
  const { toast } = useToast();
  const [sellers, setSellers] = useState<AdminSeller[] | null>(null);
  const [search, setSearch] = useState("");
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await api<{ sellers: AdminSeller[] }>("/api/admin/sellers");
        if (!cancelled) setSellers(data.sellers);
      } catch (error) {
        if (!cancelled) {
          setSellers([]);
          toast({
            variant: "destructive",
            title: "Erro ao carregar vendedores",
            description: getErrorMessage(error),
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const filtered = useMemo(() => {
    const list = sellers ?? [];
    const query = search.trim().toLowerCase();
    if (!query) return list;
    return list.filter(
      (seller) =>
        seller.name.toLowerCase().includes(query) || seller.email.toLowerCase().includes(query)
    );
  }, [sellers, search]);
  return (
    <div>
      <PageHeader title="Vendedores" sub="Contas de produtores registadas na plataforma.">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="w-full pl-8 sm:w-64"
            placeholder="Buscar por nome ou email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </PageHeader>
      {sellers === null ? (
        <Skeleton className="h-72 w-full rounded-xl" />
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-secondary">
            <Store className="size-5 text-muted-foreground" />
          </div>
          <p className="text-sm text-muted-foreground">
            {sellers.length === 0
              ? "Ainda não há vendedores registados."
              : "Nenhum vendedor encontrado para esta busca."}
          </p>
        </div>
      ) : (
        <Card className="py-0">
          <CardContent className="overflow-x-auto py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Telefone</TableHead>
                  <TableHead>Plano</TableHead>
                  <TableHead className="text-right">Produtos</TableHead>
                  <TableHead className="text-right">Encomendas</TableHead>
                  <TableHead>Desde</TableHead>
                  <TableHead>Válido até</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((seller) => (
                  <TableRow key={seller.id}>
                    <TableCell className="max-w-40 truncate font-medium">{seller.name}</TableCell>
                    <TableCell className="max-w-52 truncate text-muted-foreground">
                      {seller.email}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{seller.phone || "Sem telefone"}</TableCell>
                    <TableCell>
                      <PlanBadge plan={seller.plan} />
                    </TableCell>
                    <TableCell className="text-right">{seller.products}</TableCell>
                    <TableCell className="text-right">{seller.orders}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {fmtDate(seller.createdAt)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {seller.planExpiresAt ? fmtDate(seller.planExpiresAt) : "N/A"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
// ============ Painel: Encomendas ============
function AdminOrdersPanel() {
  const { toast } = useToast();
  const [orders, setOrders] = useState<AdminOrder[] | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await api<{ orders: AdminOrder[] }>("/api/admin/orders");
        if (!cancelled) setOrders(data.orders);
      } catch (error) {
        if (!cancelled) {
          setOrders([]);
          toast({
            variant: "destructive",
            title: "Erro ao carregar encomendas",
            description: getErrorMessage(error),
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const filtered = useMemo(() => {
    const list = orders ?? [];
    const query = search.trim().toLowerCase();
    return list.filter((order) => {
      const haystack = [
        order.orderNumber,
        order.customer?.name ?? "",
        order.customer?.email ?? "",
        order.product?.name ?? "",
        order.owner?.name ?? "",
      ]
        .join(" ")
        .toLowerCase();
      const matchesQuery = !query || haystack.includes(query);
      const matchesStatus = statusFilter === "ALL" || order.status === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [orders, search, statusFilter]);
  return (
    <div>
      <PageHeader title="Encomendas" sub="Todas as encomendas da plataforma, de todos os vendedores.">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="w-full pl-8 sm:w-64"
            placeholder="Buscar por encomenda, cliente ou vendedor"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">Todos os estados</SelectItem>
            {Object.keys(ORDER_STATUS_LABEL).map((status) => (
              <SelectItem key={status} value={status}>
                {ORDER_STATUS_LABEL[status]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PageHeader>
      {orders === null ? (
        <Skeleton className="h-72 w-full rounded-xl" />
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-secondary">
            <ShoppingCart className="size-5 text-muted-foreground" />
          </div>
          <p className="text-sm text-muted-foreground">
            {orders.length === 0
              ? "Ainda não há encomendas na plataforma."
              : "Nenhuma encomenda encontrada para os filtros escolhidos."}
          </p>
        </div>
      ) : (
        <Card className="py-0">
          <CardContent className="overflow-x-auto py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Encomenda</TableHead>
                  <TableHead>Produto</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Vendedor</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Método</TableHead>
                  <TableHead>Data</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="font-mono text-xs">{order.orderNumber}</TableCell>
                    <TableCell className="max-w-40 truncate">
                      {order.product?.name ?? "N/A"}
                    </TableCell>
                    <TableCell>
                      <p className="max-w-40 truncate text-sm">{order.customer?.name ?? "N/A"}</p>
                      <p className="max-w-40 truncate text-xs text-muted-foreground">
                        {order.customer?.email ?? ""}
                      </p>
                    </TableCell>
                    <TableCell className="max-w-36 truncate">
                      {order.owner?.name ?? "N/A"}
                    </TableCell>
                    <TableCell className="text-right">{formatKz(order.total)} Kz</TableCell>
                    <TableCell>
                      <OrderStatusBadge status={order.status} />
                    </TableCell>
                    <TableCell>
                      <MethodBadge method={order.paymentMethod} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {fmtDate(order.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
// ============ Painel: Auditoria ============
function AuditPanel() {
  const { toast } = useToast();
  const [logs, setLogs] = useState<AuditLog[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await api<{ logs: AuditLog[] }>("/api/admin/audit");
        if (!cancelled) setLogs(data.logs);
      } catch (error) {
        if (!cancelled) {
          setLogs([]);
          toast({
            variant: "destructive",
            title: "Erro ao carregar registos",
            description: getErrorMessage(error),
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <div>
      <PageHeader
        title="Auditoria"
        sub="Registo das ações mais relevantes na plataforma (últimos 100 eventos)."
      />
      {logs === null ? (
        <Skeleton className="h-80 w-full rounded-xl" />
      ) : logs.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-secondary">
            <FileText className="size-5 text-muted-foreground" />
          </div>
          <p className="text-sm text-muted-foreground">Ainda não há registos de auditoria.</p>
        </div>
      ) : (
        <Card className="py-2">
          <CardContent className="px-4 py-0">
            <div className="max-h-[600px] overflow-y-auto pr-1">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-col gap-1 border-b py-3 last:border-0 sm:flex-row sm:items-center sm:gap-3"
                >
                  <Badge variant="outline" className="w-fit font-mono text-[11px]">
                    {log.action}
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">
                      {log.actor?.name ?? "Sistema"}
                      <span className="ml-1.5 text-xs text-muted-foreground">
                        {log.actor?.email ?? ""}
                      </span>
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {log.target ? `Alvo: ${log.target}` : ""}
                      {log.target && log.meta ? " · " : ""}
                      {log.meta ?? ""}
                    </p>
                  </div>
                  <span className="whitespace-nowrap text-xs text-muted-foreground">
                    {fmtDateTime(log.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
