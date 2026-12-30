import { CATEGORIES } from "@/lib/content/schemas";

/**
 * The trivia questions as a spreadsheet (the same columns as the workbook the owner
 * edits). Download writes these headers; upload reads them back into the CSV row shape
 * that `csvRowToContent("questions", …)` validates. The "Correct answer" column is for
 * reading only: the letter column is what counts.
 */
export const QUESTION_HEADERS = [
  "ID",
  "Language",
  "Category",
  "Difficulty",
  "Question",
  "Choice A",
  "Choice B",
  "Choice C",
  "Choice D",
  "Correct (letter)",
  "Correct answer",
  "Source URL",
  "Status",
  "Explanation",
  "Country tags",
] as const;
export const QUESTION_WIDTHS = [12, 9, 22, 10, 46, 20, 20, 20, 20, 10, 24, 40, 10, 30, 12];
export const LETTERS = ["A", "B", "C", "D"] as const;

export type QuestionRow = {
  id: string;
  lang: string;
  category: string;
  difficulty: string;
  question: string;
  options: string[];
  answer_index: number;
  source_url: string | null;
  status: string;
  explanation: string | null;
  country_tags: string[] | null;
};

/** "جغرافيا / Geography" style label. */
export const categoryLabel = (code: string, names: { ar: Record<string, string>; en: Record<string, string> }) =>
  names.ar[code] && names.en[code] ? `${names.ar[code]} / ${names.en[code]}` : code;

export function questionsToSheet(rows: QuestionRow[], names: { ar: Record<string, string>; en: Record<string, string> }): string[][] {
  return [
    [...QUESTION_HEADERS],
    ...rows.map((q) => [
      q.id,
      q.lang,
      categoryLabel(q.category, names),
      q.difficulty,
      q.question,
      ...[0, 1, 2, 3].map((i) => q.options[i] ?? ""),
      LETTERS[q.answer_index] ?? "",
      q.options[q.answer_index] ?? "",
      q.source_url ?? "",
      q.status,
      q.explanation ?? "",
      (q.country_tags ?? []).join("|"),
    ]),
  ];
}

/** The category's code from a code, an Arabic or English name, or "Arabic / English". Unknown → as typed (validation reports it). */
export function categoryCode(value: string, names: { ar: Record<string, string>; en: Record<string, string> }): string {
  const v = value.trim();
  if ((CATEGORIES as readonly string[]).includes(v.toLowerCase())) return v.toLowerCase();
  const parts = v.split("/").map((s) => s.trim().toLowerCase());
  for (const code of CATEGORIES) {
    const ar = names.ar[code]?.toLowerCase();
    const en = names.en[code]?.toLowerCase();
    if (parts.some((p) => p === ar || p === en)) return code;
  }
  return v;
}

/** A sheet record (lower-cased headers) → the CSV row keys for questions. */
export function sheetToCsvRow(r: Record<string, string>, names: { ar: Record<string, string>; en: Record<string, string> }): Record<string, string> {
  const letter = (r["correct (letter)"] ?? "").trim().toUpperCase();
  const idx = (LETTERS as readonly string[]).indexOf(letter);
  return {
    id: r["id"] ?? "",
    lang: (r["language"] ?? "").toLowerCase(),
    category: categoryCode(r["category"] ?? "", names),
    difficulty: (r["difficulty"] ?? "").toLowerCase(),
    question: r["question"] ?? "",
    option_1: r["choice a"] ?? "",
    option_2: r["choice b"] ?? "",
    option_3: r["choice c"] ?? "",
    option_4: r["choice d"] ?? "",
    answer_index: idx >= 0 ? String(idx) : "",
    source_url: r["source url"] ?? "",
    status: (r["status"] ?? "").toLowerCase(),
    explanation: r["explanation"] ?? "",
    country_tags: r["country tags"] ?? "",
  };
}
