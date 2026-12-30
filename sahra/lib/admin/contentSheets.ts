import type { UploadKind } from "./content";
import { questionsToSheet, QUESTION_HEADERS, QUESTION_WIDTHS, sheetToCsvRow, type QuestionRow } from "./questionSheet";

/**
 * Every uploadable content type as a sheet of one workbook (pure). Download writes one
 * sheet per type; upload finds each sheet by its name and headers and turns its rows into
 * the CSV row shape that `csvRowToContent` + the Zod schemas check. Sheet names and
 * headers are the ones in the workbook the owner edits.
 */
type Names = { ar: Record<string, string>; en: Record<string, string> };
type Db = Record<string, unknown>;
type Rec = Record<string, string>;

export type SheetSpec = {
  kind: UploadKind;
  sheet: string;
  headers: readonly string[];
  /** Headers that must be present for the sheet to be read. */
  required: string[];
  widths: number[];
  select: string;
  order: string;
  toRows: (rows: Db[], names: Names) => string[][];
  fromRecords: (records: Rec[], names: Names) => Rec[];
};

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
const lower = (v: string | undefined) => (v ?? "").trim().toLowerCase();
/** Cells that hold several values: split on "|". */
const parts = (v: string | undefined) => (v ?? "").split("|").map((x) => x.trim()).filter(Boolean);

export const SHEETS: readonly SheetSpec[] = [
  {
    kind: "questions",
    sheet: "Trivia questions",
    headers: QUESTION_HEADERS,
    required: ["ID", "Question", "Correct (letter)"],
    widths: QUESTION_WIDTHS,
    select: "id, lang, category, difficulty, question, options, answer_index, source_url, status, explanation, country_tags",
    order: "id",
    toRows: (rows, names) => questionsToSheet(rows as unknown as QuestionRow[], names).slice(1),
    fromRecords: (records, names) => records.filter((r) => r["id"]).map((r) => sheetToCsvRow(r, names)),
  },
  {
    kind: "charades",
    sheet: "Charades words",
    headers: ["Language", "Word", "Category", "Difficulty (1-3)", "Status"],
    required: ["Word", "Difficulty (1-3)"],
    widths: [9, 26, 18, 14, 10],
    select: "lang, word, category, difficulty, status",
    order: "word",
    toRows: (rows) => rows.map((r) => [s(r.lang), s(r.word), s(r.category), s(r.difficulty), s(r.status)]),
    fromRecords: (records) =>
      records
        .filter((r) => r["word"])
        .map((r) => ({ lang: lower(r["language"]), word: r["word"], category: r["category"] ?? "", difficulty: r["difficulty (1-3)"] ?? "", status: lower(r["status"]) })),
  },
  {
    kind: "traits",
    sheet: "Who among us traits",
    // Banned traits (appearance, religion, …) are never in the sheet and can't be changed by upload.
    headers: ["ID", "Language", "Trait (مين فينا…؟)", "Mood (lowest)", "Status"],
    required: ["ID", "Trait (مين فينا…؟)"],
    widths: [14, 9, 40, 12, 10],
    select: "id, lang, text, mood_min, status",
    order: "id",
    toRows: (rows) => rows.map((r) => [s(r.id), s(r.lang), s(r.text), s(r.mood_min), s(r.status)]),
    fromRecords: (records) =>
      records
        .filter((r) => r["id"])
        .map((r) => ({ id: r["id"], lang: lower(r["language"]), text: r["trait (مين فينا…؟)"] ?? "", mood_min: lower(r["mood (lowest)"]), banned: "false", status: lower(r["status"]) })),
  },
  {
    kind: "prompts",
    sheet: "Secret prompts",
    headers: ["ID", "Language", "Prompt", "Mood (lowest)", "Status"],
    required: ["ID", "Prompt"],
    widths: [14, 9, 50, 12, 10],
    select: "id, lang, text, mood_min, status",
    order: "id",
    toRows: (rows) => rows.map((r) => [s(r.id), s(r.lang), s(r.text), s(r.mood_min), s(r.status)]),
    fromRecords: (records) =>
      records.filter((r) => r["id"]).map((r) => ({ id: r["id"], lang: lower(r["language"]), text: r["prompt"] ?? "", mood_min: lower(r["mood (lowest)"]), status: lower(r["status"]) })),
  },
  {
    kind: "knowme",
    sheet: "Do you know me",
    headers: ["ID", "Language", "Question about the hot seat", "Choice A", "Choice B", "Choice C", "Choice D", "Mood (lowest)", "Status"],
    required: ["ID", "Question about the hot seat"],
    widths: [16, 9, 44, 18, 18, 18, 18, 12, 10],
    select: "id, lang, text, options, mood_min, status",
    order: "id",
    toRows: (rows) =>
      rows.map((r) => {
        const o = list(r.options);
        return [s(r.id), s(r.lang), s(r.text), o[0] ?? "", o[1] ?? "", o[2] ?? "", o[3] ?? "", s(r.mood_min), s(r.status)];
      }),
    fromRecords: (records) =>
      records.filter((r) => r["id"]).map((r) => ({
        id: r["id"],
        lang: lower(r["language"]),
        text: r["question about the hot seat"] ?? "",
        options: ["choice a", "choice b", "choice c", "choice d"].map((k) => (r[k] ?? "").replace(/\|/g, "/")).filter(Boolean).join("|"),
        mood_min: lower(r["mood (lowest)"]),
        status: lower(r["status"]),
      })),
  },
  {
    kind: "bluff",
    sheet: "True or made up",
    headers: ["ID", "Language", "Fact (____ is the blank)", "Real answer", "Kassa's fake 1", "Kassa's fake 2", "Kassa's fake 3", "Mood (lowest)", "Source URL", "Status"],
    required: ["ID", "Fact (____ is the blank)", "Real answer"],
    widths: [14, 9, 50, 18, 18, 18, 18, 12, 40, 10],
    select: "id, lang, text, answer, decoys, mood_min, source_url, status",
    order: "id",
    toRows: (rows) =>
      rows.map((r) => {
        const d = list(r.decoys);
        return [s(r.id), s(r.lang), s(r.text), s(r.answer), d[0] ?? "", d[1] ?? "", d[2] ?? "", s(r.mood_min), s(r.source_url), s(r.status)];
      }),
    fromRecords: (records) =>
      records.filter((r) => r["id"]).map((r) => ({
        id: r["id"],
        lang: lower(r["language"]),
        text: r["fact (____ is the blank)"] ?? "",
        answer: r["real answer"] ?? "",
        decoys: ["kassa's fake 1", "kassa's fake 2", "kassa's fake 3"].map((k) => (r[k] ?? "").replace(/\|/g, "/")).filter(Boolean).join("|"),
        mood_min: lower(r["mood (lowest)"]),
        source_url: r["source url"] ?? "",
        status: lower(r["status"]),
      })),
  },
  {
    kind: "lists",
    sheet: "Name them all",
    headers: ["List ID", "Language", "List title", "Seconds", "#", "Correct item", "Also accepted (aliases)", "Source URL", "Status"],
    required: ["List ID", "Correct item"],
    widths: [12, 9, 30, 9, 5, 26, 30, 40, 10],
    select: "id, lang, title, seconds, items, source_url, status",
    order: "id",
    // One row per item; the list's title, time, source and status come from its first row.
    toRows: (rows) =>
      rows.flatMap((r) =>
        (Array.isArray(r.items) ? (r.items as { name: string; aliases?: string[] }[]) : []).map((it, i) => [
          s(r.id),
          s(r.lang),
          s(r.title),
          s(r.seconds),
          String(i + 1),
          it.name,
          (it.aliases ?? []).join(" | "),
          s(r.source_url),
          s(r.status),
        ]),
      ),
    fromRecords: (records) => {
      const byId = new Map<string, Rec[]>();
      for (const r of records) {
        const id = r["list id"];
        if (!id) continue;
        byId.set(id, [...(byId.get(id) ?? []), r]);
      }
      return [...byId.entries()].map(([id, rows]) => {
        const first = rows[0];
        const items = rows
          .filter((r) => (r["correct item"] ?? "").trim())
          .map((r) => [r["correct item"], ...parts(r["also accepted (aliases)"])].map((x) => x.replace(/[;|]/g, " ").trim()).join(";"))
          .join("|");
        return { id, lang: lower(first["language"]), title: first["list title"] ?? "", seconds: first["seconds"] ?? "", items, source_url: first["source url"] ?? "", status: lower(first["status"]) };
      });
    },
  },
];

export const sheetFor = (kind: UploadKind) => SHEETS.find((x) => x.kind === kind)!;
