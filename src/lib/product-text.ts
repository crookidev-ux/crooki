// Product text in the visitor's language. New products are often saved without
// English: they fall back to Spanish, so no card, cart or order is left blank.
const pick = (es: string | null | undefined, en: string | null | undefined, locale: string) =>
  ((locale === "en" && en?.trim()) || es || "").trim();

export const productName = (p: { name_es: string; name_en?: string | null }, locale: string) =>
  pick(p.name_es, p.name_en, locale);

export const productDescription = (
  p: { description_es?: string | null; description_en?: string | null },
  locale: string,
) => pick(p.description_es, p.description_en, locale);
