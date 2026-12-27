import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

export default async function StoreNotFound() {
  const t = await getTranslations("not_found");
  const tHero = await getTranslations("hero");
  return (
    <section className="mx-auto flex max-w-xl flex-col items-center px-4 py-24 text-center md:py-32">
      <h1 className="text-4xl font-black md:text-5xl" style={{ color: "#8b0031" }}>
        {t("title")}
      </h1>
      <p className="mt-4 text-lg text-gray-600">{t("text")}</p>
      <Link
        href="/menu"
        className="mt-8 inline-flex items-center justify-center rounded-full px-8 py-4 text-lg font-bold text-white transition-opacity hover:opacity-90"
        style={{ backgroundColor: "#8b0031" }}
      >
        {tHero("cta_menu")}
      </Link>
    </section>
  );
}
