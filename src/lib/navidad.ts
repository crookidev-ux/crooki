import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createPublicClient, STORE_TAG } from "@/lib/supabase/public";
import { dropEndedSale } from "@/lib/promo";
import { isMissingTable } from "@/lib/missing-table";
import type { CategoryRow, Product, ProductOption } from "@/lib/types";

// Public reads for the Christmas catalog (/navidad, /navidad/[slug], the
// Header/Footer link and the sitemap). With no database or no
// navidad category the loaders return nothing and the pages 404. A failed read
// throws: the pages are cached, so Next.js keeps serving the last good copy
// instead of caching a 404.

function hasDatabase(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return !!url && !url.includes("your_");
}

const byOrder = (a: { display_order: number }, b: { display_order: number }) =>
  a.display_order - b.display_order;

/** Photos in the admin's order (the first one is the cover). */
function withSortedImages(p: Product): Product {
  return { ...dropEndedSale(p), product_images: [...(p.product_images ?? [])].sort(byOrder) };
}

/**
 * Attaches each product's options («Caja x2»…), in display order. Separate
 * query (not an embed) so the pages keep working before migration
 * 20261126000000 creates the table: then no product has options.
 */
async function withOptions(supabase: ReturnType<typeof createPublicClient>, products: Product[]): Promise<Product[]> {
  if (products.length === 0) return products;
  const { data, error } = await supabase
    .from("product_options")
    .select("*")
    .in("product_id", products.map((p) => p.id))
    .order("display_order");
  if (error) {
    if (isMissingTable(error)) return products;
    throw error;
  }
  const rows = (data as ProductOption[] | null) ?? [];
  return products.map((p) => ({ ...p, product_options: rows.filter((o) => o.product_id === p.id) }));
}

/** Visible categories of kind "navidad", in display order. Cached per request. */
export const loadNavidadCategories = cache(async (): Promise<CategoryRow[]> => {
  if (!hasDatabase()) return [];
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("categories")
    .select("*")
    .eq("kind", "navidad")
    .order("display_order");
  if (error) throw error;
  return ((data as CategoryRow[] | null) ?? []).filter((c) => c.visible !== false);
});

/**
 * Whether the Header/Footer show the «Navidad» link. Cookie-less anon read,
 * cached 5 min, so the layout doesn't make every page (legal, etc.) dynamic.
 */
const readNavidadLink = unstable_cache(
  async (): Promise<boolean> => {
    const { data, error } = await createPublicClient()
      .from("categories")
      .select("visible")
      .eq("kind", "navidad");
    if (error) throw error; // never cache a failure
    return (data ?? []).some((c) => c.visible !== false);
  },
  ["navidad-link"],
  { revalidate: 300, tags: [STORE_TAG] },
);

export async function hasVisibleNavidad(): Promise<boolean> {
  if (!hasDatabase()) return false;
  try {
    return await readNavidadLink();
  } catch (err) {
    // The checkout shares this layout: a missing link must not take it down.
    console.error("hasVisibleNavidad", err);
    return false;
  }
}

/** Products of the visible navidad categories (with a slug), with their category. */
export const loadNavidadProducts = cache(async (): Promise<Product[]> => {
  const categories = await loadNavidadCategories();
  if (categories.length === 0) return [];
  const supabase = createPublicClient();
  const { data, error } = await supabase
    .from("products")
    .select("*, product_images(*)")
    .in("category", categories.map((c) => c.slug))
    .not("slug", "is", null)
    .order("display_order");
  if (error) throw error;
  return withOptions(supabase, ((data as Product[] | null) ?? []).map(withSortedImages));
});

/** One product page, or null (unknown slug, hidden category, not navidad). */
export const loadNavidadProduct = cache(
  async (slug: string): Promise<{ product: Product; category: CategoryRow } | null> => {
    const categories = await loadNavidadCategories();
    if (categories.length === 0) return null;
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("products")
      .select("*, product_images(*)")
      .eq("slug", slug)
      .in("category", categories.map((c) => c.slug))
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const [product] = await withOptions(supabase, [withSortedImages(data as Product)]);
    const category = categories.find((c) => c.slug === product.category)!;
    return { product, category };
  },
);
