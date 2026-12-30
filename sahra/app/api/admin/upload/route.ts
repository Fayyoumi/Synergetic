import { NextResponse } from "next/server";
import { z } from "zod";
import { csvRowToContent, parseCsv, uploadRequest, type UploadKind } from "@/lib/admin/content";
import { SHEETS } from "@/lib/admin/contentSheets";
import { readXlsx, sheetByName } from "@/lib/admin/xlsx";
import { bluffSchema, charadesWordSchema, knowMeSchema, nameAllListSchema, promptSchema, questionSchema, traitSchema } from "@/lib/content/schemas";
import { adminContext } from "@/lib/server/admin";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

const CATEGORY_NAMES = { ar: ar.categories as Record<string, string>, en: en.categories as Record<string, string> };
const SCHEMAS = { questions: questionSchema, charades: charadesWordSchema, traits: traitSchema, prompts: promptSchema, knowme: knowMeSchema, bluff: bluffSchema, lists: nameAllListSchema } as const;
const TABLES = { questions: "questions", charades: "charades_words", traits: "traits", prompts: "prompts", knowme: "knowme_questions", bluff: "bluff_facts", lists: "name_lists" } as const;
const KEYS = { questions: "id", charades: "lang,word", traits: "id", prompts: "id", knowme: "id", bluff: "id", lists: "id" } as const;

type RowError = { row: number; message: string; sheet?: string };
type Db = Extract<Awaited<ReturnType<typeof adminContext>>, { ok: true }>["db"];

/**
 * Uploads content from CSV, JSON or an Excel workbook. Every row is validated (approved
 * facts need a source); invalid rows are reported and skipped. Existing approved or
 * retired content is never turned back into a draft, and a banned trait is never changed.
 * An Excel workbook imports every sheet it recognises (by name and headers), whatever `kind` says.
 */
export async function POST(request: Request) {
  const ctx = await adminContext();
  if (!ctx.ok) return ctx.response;
  const parsed = uploadRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  const { kind, format, text } = parsed.data;

  let batches: { kind: UploadKind; sheet?: string; raw: unknown[] }[];
  try {
    if (format === "xlsx") {
      const sheets = readXlsx(Buffer.from(text, "base64"));
      batches = SHEETS.flatMap((spec) => {
        const records = sheetByName(sheets, spec.sheet, spec.required);
        return records ? [{ kind: spec.kind, sheet: spec.sheet, raw: spec.fromRecords(records, CATEGORY_NAMES).map((r) => csvRowToContent(spec.kind, r)) }] : [];
      });
      if (!batches.length) throw new Error("no known sheet");
    } else {
      const raw = format === "json" ? JSON.parse(text) : parseCsv(text).map((r) => csvRowToContent(kind, r));
      if (!Array.isArray(raw)) throw new Error("not an array");
      batches = [{ kind, raw }];
    }
  } catch {
    return NextResponse.json({ ok: false, error: "unreadable" }, { status: 400 });
  }

  let imported = 0;
  const errors: RowError[] = [];
  const sheets: { kind: UploadKind; sheet: string; imported: number; errors: number }[] = [];
  for (const b of batches) {
    const r = await importRows(ctx.db, b.kind, b.raw);
    if ("error" in r) return NextResponse.json({ ok: false, error: "server_error", message: r.error }, { status: 500 });
    imported += r.imported;
    errors.push(...r.errors.map((e) => (b.sheet ? { ...e, sheet: b.sheet } : e)));
    if (b.sheet) sheets.push({ kind: b.kind, sheet: b.sheet, imported: r.imported, errors: r.errors.length });
  }
  return NextResponse.json({ ok: true, imported, errors, ...(format === "xlsx" ? { sheets } : {}) });
}

async function importRows(db: Db, kind: UploadKind, raw: unknown[]): Promise<{ imported: number; errors: RowError[] } | { error: string }> {
  const valid: { r: Record<string, unknown>; row: number }[] = [];
  const errors: RowError[] = [];
  raw.forEach((r, i) => {
    const result = SCHEMAS[kind].safeParse(r);
    if (result.success) valid.push({ r: result.data as Record<string, unknown>, row: i + 1 });
    else errors.push({ row: i + 1, message: z.prettifyError(result.error).slice(0, 300) });
  });

  // Never downgrade: keep an existing approved/retired status when the upload says draft.
  const keyOf = (r: Record<string, unknown>) => (kind === "charades" ? `${r.lang}|${r.word}` : String(r.id));
  const { data: existing } = await db.from(TABLES[kind]).select(kind === "charades" ? "lang, word, status" : kind === "traits" ? "id, status, banned" : "id, status");
  const prev = new Map(
    ((existing ?? []) as unknown as Record<string, string | boolean>[]).map((e) => [kind === "charades" ? `${e.lang}|${e.word}` : String(e.id), e]),
  );
  const rows: Record<string, unknown>[] = [];
  valid.forEach(({ r, row }) => {
    const p = prev.get(keyOf(r));
    // A banned trait stays exactly as it is.
    if (kind === "traits" && p?.banned) {
      errors.push({ row, message: `${keyOf(r)}: banned traits can't be changed by upload` });
      return;
    }
    // Images are attached only through the admin's image upload, never from a file.
    const { banned_topic: _ignored, image_path: _image, image_credit: _credit, ...rest } = r as Record<string, unknown> & {
      banned_topic?: unknown;
      image_path?: unknown;
      image_credit?: unknown;
    };
    void _ignored;
    void _image;
    void _credit;
    rows.push(p && p.status !== "draft" && rest.status === "draft" ? { ...rest, status: p.status } : rest);
  });
  if (rows.length) {
    const { error } = await db.from(TABLES[kind]).upsert(rows, { onConflict: KEYS[kind] });
    if (error) return { error: error.message };
  }
  return { imported: rows.length, errors };
}
