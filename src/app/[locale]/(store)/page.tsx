import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { alternatesFor } from "@/lib/seo";
import Hero from "@/components/home/Hero";
import FeaturedProducts from "@/components/home/FeaturedProducts";
import AboutSection from "@/components/home/AboutSection";
import SocialSection from "@/components/home/SocialSection";
import type { Product } from "@/lib/types";
import { mockProducts } from "@/lib/mock-products";
import { dropEndedSale, isSaleActive } from "@/lib/promo";
import { createPublicClient } from "@/lib/supabase/public";
import { parseActiveSeason, type SeasonId } from "@/lib/seasons";
import { getActiveSeason } from "@/lib/seasons.data";
import { getLatestSocialPosts } from "@/lib/social.data";
import { hasVisibleNavidad } from "@/lib/navidad";

// Served from cache; regenerated at most every 5 minutes, or at once when the
// admin saves (revalidateStore). A failed read throws on purpose: Next.js then
// keeps serving the last good copy instead of caching a broken page.
export const revalidate = 300;

async function getProducts(): Promise<Product[]> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL.includes("your_")) {
    return mockProducts.slice(0, 6);
  }
  const supabase = createPublicClient();
  // Featured products skip categories the admin hid from the customer pages.
  const { data: cats, error: catsError } = await supabase
    .from("categories")
    .select("slug, visible, kind");
  if (catsError) throw catsError;
  // Christmas products have their own pages (/navidad): keep them off the home grid.
  const visibleSlugs = ((cats as { slug: string; visible?: boolean; kind?: string }[] | null) ?? [])
    .filter((c) => c.visible !== false && c.kind !== "navidad")
    .map((c) => c.slug);
  let query = supabase
    .from("products")
    .select("*, product_images(*)")
    .eq("available", true);
  if (visibleSlugs.length > 0) query = query.in("category", visibleSlugs);
  // All available products (the catalog is small) so a sale outside the
  // first six still reaches the home: active sales go first, then display_order.
  const { data, error } = await query.order("display_order");
  if (error) throw error;
  const now = new Date();
  return (data as Product[])
    .map((p) => dropEndedSale(p, now))
    .sort((a, b) => Number(isSaleActive(b, now)) - Number(isSaleActive(a, now)))
    .slice(0, 6);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  return {
    title: { absolute: t("home_title") },
    description: t("site_description"),
    alternates: alternatesFor("/", locale),
  };
}

// In development only, ?temporada=<id> (or ?temporada=ninguna) previews a
// season without touching the real setting.
function previewSeason(value: string | undefined): SeasonId | null | undefined {
  if (process.env.NODE_ENV === "production" || value === undefined) return undefined;
  return value === "ninguna" ? null : parseActiveSeason(value);
}

export default async function HomePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ temporada?: string }>;
}) {
  const { locale } = await params;
  // Reading searchParams makes the page render on every visit: development only.
  const temporada = process.env.NODE_ENV === "production" ? undefined : (await searchParams).temporada;
  const [products, activeSeason, socialPosts, showNavidad] = await Promise.all([
    getProducts(),
    getActiveSeason(),
    getLatestSocialPosts(),
    hasVisibleNavidad(),
  ]);
  const preview = previewSeason(temporada);
  const season = preview === undefined ? activeSeason : preview;

  return (
    <>
      <Hero locale={locale} season={season} showNavidad={showNavidad} />
      <FeaturedProducts products={products} locale={locale} />
      <AboutSection locale={locale} />
      <SocialSection locale={locale} posts={socialPosts} />
    </>
  );
}
