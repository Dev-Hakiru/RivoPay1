import { ViewRouter } from "@/components/view-router";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const first = (v: string | string[] | undefined): string | undefined =>
    Array.isArray(v) ? v[0] : v;

  const initialParams = {
    view: first(sp.view) || "landing",
    slug: first(sp.slug),
    order: first(sp.order),
    productId: first(sp.productId),
    tab: first(sp.tab),
    id: first(sp.id),
  };

  return <ViewRouter initialParams={initialParams} />;
}
