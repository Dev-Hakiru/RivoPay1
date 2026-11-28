"use client";

import { useEffect, useState } from "react";
import { navigate, type ViewParams } from "@/lib/client";
import { LandingView } from "@/components/views/landing";
import { AuthView } from "@/components/views/auth";
import { CheckoutView } from "@/components/views/checkout";
import { SuccessView } from "@/components/views/success";
import { MembersView } from "@/components/views/members";
import { ProducerView } from "@/components/views/producer";
import { AdminView } from "@/components/views/admin";

export function ViewRouter({ initialParams }: { initialParams: ViewParams }) {
  // Os parâmetros vêm do servidor (SSR consistente) e são sincronizados
  // com a URL via popstate nas navegações client-side.
  const [params, setParams] = useState<ViewParams>(initialParams);

  useEffect(() => {
    const sync = () => setParams(parseCurrent());
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  switch (params.view) {
    case "auth":
      return <AuthView />;
    case "checkout":
      return <CheckoutView slug={params.slug} />;
    case "success":
      return <SuccessView order={params.order} />;
    case "members":
      return <MembersView productId={params.productId} />;
    case "producer":
      return <ProducerView tab={params.tab} id={params.id} />;
    case "admin":
      return <AdminView tab={params.tab} />;
    default:
      return <LandingView />;
  }
}

function parseCurrent(): ViewParams {
  const p = new URLSearchParams(window.location.search);
  return {
    view: p.get("view") || "landing",
    slug: p.get("slug") || undefined,
    order: p.get("order") || undefined,
    productId: p.get("productId") || undefined,
    tab: p.get("tab") || undefined,
    id: p.get("id") || undefined,
  };
}

// Re-exporta navigate para conveniência dos consumidores
export { navigate };
