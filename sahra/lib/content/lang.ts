
export type ContentLocale = "ar" | "en";

/** The languages to fetch for a locale: English falls back to Arabic. */
export const langsFor = (locale: ContentLocale | null | undefined): ContentLocale[] => (locale === "en" ? ["en", "ar"] : ["ar"]);

/**
 * Keeps the rows in the wanted language when there are at least `min` of them;
 * otherwise the Arabic rows (Arabic is the main language, so it always has the most).
 */
export function preferLang<T extends { lang: string }>(rows: T[], locale: ContentLocale | null | undefined, min = 1): T[] {
  if (locale === "en") {
    const en = rows.filter((r) => r.lang === "en");
    if (en.length >= min) return en;
  }
  return rows.filter((r) => r.lang === "ar");
}
