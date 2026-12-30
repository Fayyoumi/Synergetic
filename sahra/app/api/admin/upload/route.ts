import { NextResponse } from "next/server";
import { z } from "zod";
import { csvRowToContent, parseCsv, uploadRequest } from "@/lib/admin/content";
import { bluffSchema, charadesWordSchema, knowMeSchema, nameAllListSchema, promptSchema, questionSchema, traitSchema } from "@/lib/content/schemas";
import { sheetToCsvRow } from "@/lib/admin/questionSheet";
import { readXlsx, sheetRecords } from "@/lib/admin/xlsx";
import { adminContext } from "@/lib/server/admin";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

const CATEGORY_NAMES = { ar: ar.categories as Record<string, string>, en: en.categories as Record<string, string> };

const SCHEMAS = { questions: questionSchema, charades: charadesWordSchema, traits: traitSchema, prompts: promptSchema, knowme: knowMeSchema, bluff: bluffSchema, lists: nameAllListSchema } as const;
const TABLES = { questions: "questions", charades: "charades_words", traits: "traits", prompts: "prompts", knowme: "knowme_questions", bluff: "bluff_facts", lists: "name_lists" } as const;
const KEYS = { questions: "id", charades: "lang,word", traits: "id", prompts: "id", knowme: "id", bluff: "id", lists: "id" } as const;

/**
 * Uploads content from CSV or JSON. Every row is validated (approved questions
 * need a source); invalid rows are reported and skipped. Existing approved or
 * retired content is never turned back into a draft.
 */
export async function POST(request: Request) {
  const ctx = await adminContext();
  if (!ctx.ok) return ctx.response;
  const parsed = uploadRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  const { kind, format, text } = parsed.data;

  let raw: unknown[];
  try {
    if (format === "xlsx") {
      // Excel: the trivia question sheet (the same columns as the download).
      if (kind !== "questions") throw new Error("xlsx is for questions");
      const records = sheetRecords(readXlsx(Buffer.from(text, "base64")), ["ID", "Question", "Correct (letter)"]);
      if (!records) throw new Error("no question sheet");
      raw = records.filter((r) => r["id"]).map((r) => csvRowToContent(kind, sheetToCsvRow(r, CATEGORY_NAMES)));
    } else raw = format === "json" ? JSON.parse(text) : parseCsv(text).map((r) => csvRowToContent(kind, r));
    if (!Array.isArray(raw)) throw new Error("not an array");
  } catch {
    return NextResponse.json({ ok: false, error: "unreadable" }, { status: 400 });
  }

  const valid: Record<string, unknown>[] = [];
  const errors: { row: number; message: string }[] = [];
  raw.forEach((r, i) => {
    const result = SCHEMAS[kind].safeParse(r);
    if (result.success) valid.push(result.data as Record<string, unknown>);
    else errors.push({ row: i + 1, message: z.prettifyError(result.error).slice(0, 300) });
  });

  // Never downgrade: keep an existing approved/retired status when the upload says draft.
  const keyOf = (r: Record<string, unknown>) => (kind === "charades" ? `${r.lang}|${r.word}` : String(r.id));
  const { data: existing } = await ctx.db.from(TABLES[kind]).select(kind === "charades" ? "lang, word, status" : "id, status");
  const prev = new Map(
    ((existing ?? []) as unknown as Record<string, string>[]).map((e) => [kind === "charades" ? `${e.lang}|${e.word}` : e.id, e.status]),
  );
  const rows = valid.map((r) => {
    // Images are attached only through the admin's image upload, never from a file.
    const { banned_topic: _ignored, image_path: _image, image_credit: _credit, ...rest } = r as Record<string, unknown> & {
      banned_topic?: unknown;
      image_path?: unknown;
      image_credit?: unknown;
    };
    void _ignored;
    void _image;
    void _credit;
    const p = prev.get(keyOf(r));
    return p && p !== "draft" && rest.status === "draft" ? { ...rest, status: p } : rest;
  });
  if (rows.length) {
    const { error } = await ctx.db.from(TABLES[kind]).upsert(rows, { onConflict: KEYS[kind] });
    if (error) return NextResponse.json({ ok: false, error: "server_error", message: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, imported: rows.length, errors });
}
