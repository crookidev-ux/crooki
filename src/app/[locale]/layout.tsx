import type { Metadata } from "next";
import { Fredoka, Geist, Geist_Mono } from "next/font/google";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { getMessages, getTranslations } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { Toaster } from "@/components/ui/sonner";
import "../globals.css";

// Not preloaded: it competed with the hero photo and delayed it ~0.7 s on slow 4G.
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  preload: false,
});

const fredoka = Fredoka({
  variable: "--font-fredoka",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

// Only order codes and the admin use it: never preload it on the shop pages.
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

// This is the root layout on purpose: with <html> above [locale], the language
// had to be read from the request and every page was rendered on each visit.
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  return {
    metadataBase: new URL("https://www.crookibakebar.com"),
    title: { default: t("site_title"), template: "%s | Crooki Bake Bar" },
    description: t("site_description"),
    openGraph: {
      type: "website",
      siteName: "Crooki Bake Bar",
      locale: locale === "en" ? "en_US" : "es_CO",
      // Declared here because this openGraph object replaces the root one,
      // which would otherwise carry app/opengraph-image.jpg.
      images: [{ url: "/opengraph-image.jpg", width: 1200, height: 630, alt: t("og_alt") }],
    },
    twitter: { card: "summary_large_image", images: ["/opengraph-image.jpg"] },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  const messages = await getMessages();

  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable} ${fredoka.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <NextIntlClientProvider messages={messages}>
          {children}
          <Toaster position="bottom-center" />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
