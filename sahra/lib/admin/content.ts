import { z } from "zod";
import { imageIssue } from "@/lib/content/schemas";

/** Content types the admin can review. */
export const ADMIN_TYPES = {
  questions: { table: "questions", cols: "id, lang, category, difficulty, question, options, answer_index, source_url, image_path, image_credit, status", order: "id" },
  traits: { table: "traits", cols: "id, lang, text, mood_min, banned, status", order: "id" },
  prompts: { table: "prompts", cols: "id, lang, text, mood_min, status", order: "id" },
  knowme: { table: "knowme_questions", cols: "id, lang, text, options, mood_min, status", order: "id" },
  lists: { table: "name_lists", cols: "id, lang, title, seconds, items, source_url, status", order: "id" },
  maps: { table: "map_sets", cols: "id, lang, title, width, height, tap_r, regions, source_url, status", order: "id" },
  bluff: { table: "bluff_facts", cols: "id, lang, text, answer, decoys, mood_min, source_url, status", order: "id" },
  charades: { table: "charades_words", cols: "id, lang, word, category, difficulty, status", order: "word" },
  kassa: { table: "kassa_lines", cols: "id, lang, event, mood, text, status", order: "id" },
} as const;
export type AdminType = keyof typeof ADMIN_TYPES;
export const adminType = z.enum(Object.keys(ADMIN_TYPES) as [AdminType, ...AdminType[]]);

export const contentAction = z.object({
  type: adminType,
  id: z.string().min(1).max(80),
  action: z.enum(["approve", "retire", "draft"]),
  /** Questions and bluff facts: the source to save before approving. */
  sourceUrl: z.url().optional(),
});

/** Several rows at once (bulk review). */
export const contentBulkAction = z.object({
  type: adminType,
  ids: z.array(z.string().min(1).max(80)).min(1).max(300),
  action: z.enum(["approve", "retire", "draft"]),
});

/** Types whose rows are facts: never approved without a source. */
export const NEEDS_SOURCE: readonly AdminType[] = ["questions", "bluff", "lists", "maps"];

export type BulkSkip = "needs_source" | "banned" | "needs_image";
export type BulkRow = { id: string; source_url?: string | null; banned?: boolean | null; category?: string; image_path?: string | null; image_credit?: string | null };

/**
 * Which rows a bulk action may change. Approving never touches a fact without a source
 * or a banned trait: those are skipped (and counted), never approved.
 */
export function bulkPlan(
  type: AdminType,
  action: "approve" | "retire" | "draft",
  rows: BulkRow[],
): { apply: string[]; skipped: Record<BulkSkip, number> } {
  const skipped: Record<BulkSkip, number> = { needs_source: 0, banned: 0, needs_image: 0 };
  const apply: string[] = [];
  for (const r of rows) {
    if (action === "approve" && NEEDS_SOURCE.includes(type) && !r.source_url?.trim()) skipped.needs_source++;
    else if (action === "approve" && type === "traits" && r.banned) skipped.banned++;
    else if (action === "approve" && type === "questions" && r.category && imageIssue({ category: r.category, image_path: r.image_path, image_credit: r.image_credit })) skipped.needs_image++;
    else apply.push(r.id);
  }
  return { apply, skipped };
}

/** The admin's filter: language and a search over the row's text fields. */
export function matchesFilter(row: Record<string, unknown>, filter: { lang: "all" | "ar" | "en"; q: string }): boolean {
  if (filter.lang !== "all" && row.lang !== filter.lang) return false;
  const q = filter.q.trim().toLowerCase();
  if (!q) return true;
  const text = [row.id, row.question, row.text, row.title, row.word, row.answer, row.category, row.event]
    .concat(Array.isArray(row.options) ? row.options : [], Array.isArray(row.decoys) ? row.decoys : [])
    .filter((x) => typeof x === "string")
    .join(" ")
    .toLowerCase();
  return text.includes(q);
}

export const reportAction = z.object({ questionId: z.string().max(40), action: z.enum(["resolve", "retire"]) });

export const UPLOAD_KINDS = ["questions", "charades", "traits", "prompts", "knowme", "bluff", "lists"] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

export const uploadRequest = z.object({
  kind: z.enum(UPLOAD_KINDS),
  format: z.enum(["json", "csv", "xlsx"]),
  /** The file's text; for xlsx (questions only), the file as base64. */
  text: z.string().max(4_000_000),
});

/** Minimal RFC-4180 CSV parser (quotes, escaped quotes, commas and newlines in quotes). */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows.filter((r) => r.some((c) => c.trim() !== ""));
  if (!header) return [];
  const keys = header.map((h) => h.trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

/** Turns a CSV row into the JSON shape the content schemas expect. */
export function csvRowToContent(kind: UploadKind, r: Record<string, string>): Record<string, unknown> {
  const status = r.status || "draft";
  switch (kind) {
    case "questions":
      return {
        id: r.id,
        lang: r.lang || "ar",
        category: r.category,
        difficulty: r.difficulty,
        country_tags: r.country_tags ? r.country_tags.split("|").map((s) => s.trim()).filter(Boolean) : [],
        question: r.question,
        options: [r.option_1, r.option_2, r.option_3, r.option_4],
        // An empty answer must fail validation, not become choice 1 (Number("") is 0).
        answer_index: r.answer_index?.trim() ? Number(r.answer_index) : NaN,
        explanation: r.explanation || null,
        source_url: r.source_url || null,
        status,
      };
    case "charades":
      return { lang: r.lang || "ar", word: r.word, category: r.category, difficulty: Number(r.difficulty), status };
    case "traits":
      return { id: r.id, lang: r.lang || "ar", text: r.text, mood_min: r.mood_min || "family", banned: r.banned === "true", status };
    case "prompts":
      return { id: r.id, lang: r.lang || "ar", text: r.text, mood_min: r.mood_min || "family", status };
    case "knowme":
      return {
        id: r.id,
        lang: r.lang || "ar",
        text: r.text,
        options: (r.options ?? "").split("|").map((s) => s.trim()).filter(Boolean),
        mood_min: r.mood_min || "family",
        status,
      };
    case "lists":
      // items: "name;alias;alias|name2|…"
      return {
        id: r.id,
        lang: r.lang || "ar",
        title: r.title,
        seconds: Number(r.seconds || 60),
        items: (r.items ?? "")
          .split("|")
          .map((s) => s.split(";").map((x) => x.trim()).filter(Boolean))
          .filter((xs) => xs.length > 0)
          .map(([name, ...aliases]) => ({ name, aliases })),
        source_url: r.source_url || null,
        status,
      };
    case "bluff":
      return {
        id: r.id,
        lang: r.lang || "ar",
        text: r.text,
        answer: r.answer,
        decoys: (r.decoys ?? "").split("|").map((s) => s.trim()).filter(Boolean),
        mood_min: r.mood_min || "family",
        source_url: r.source_url || null,
        status,
      };
  }
}
