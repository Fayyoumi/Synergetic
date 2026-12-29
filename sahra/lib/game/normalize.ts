/** Loose answer matching for typed answers ("True or made up?", "Name them all"). Pure. */

/**
 * Compares answers loosely: case, spaces, Arabic diacritics and tatweel, alef/ya/ta-marbuta
 * forms, the hamza, Arabic-Indic digits, a leading "ال" on any word and a leading English "the" don't count.
 */
export function normalizeAnswer(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ء/g, "")
    .replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[.,!?؟،:؛"'()\-]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .filter((w, i, all) => !(i === 0 && w === "the" && all.length > 1))
    .map((w) => (w.length > 3 && w.startsWith("ال") ? w.slice(2) : w))
    .join(" ");
}
