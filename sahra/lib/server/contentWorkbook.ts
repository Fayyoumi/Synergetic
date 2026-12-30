import type { SupabaseClient } from "@supabase/supabase-js";
import type { UploadKind } from "@/lib/admin/content";
import { SHEETS } from "@/lib/admin/contentSheets";
import { writeXlsx } from "@/lib/admin/xlsx";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

const NAMES = { ar: ar.categories as Record<string, string>, en: en.categories as Record<string, string> };

/** The content workbook (every status and language): one sheet per type asked for. */
export async function contentWorkbook(db: SupabaseClient, kinds: readonly UploadKind[]): Promise<Buffer> {
  const sheets = [];
  for (const spec of SHEETS.filter((x) => kinds.includes(x.kind))) {
    const table = { questions: "questions", charades: "charades_words", traits: "traits", prompts: "prompts", knowme: "knowme_questions", bluff: "bluff_facts", lists: "name_lists" }[spec.kind];
    const rows: Record<string, unknown>[] = [];
    for (let from = 0; ; from += 1000) {
      let q = db.from(table).select(spec.select).order(spec.order).range(from, from + 999);
      if (spec.kind === "traits") q = q.eq("banned", false);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      rows.push(...((data ?? []) as unknown as Record<string, unknown>[]));
      if (!data || data.length < 1000) break;
    }
    sheets.push({ name: spec.sheet, rows: [[...spec.headers], ...spec.toRows(rows, NAMES)], widths: spec.widths });
  }
  return writeXlsx(sheets);
}

export function xlsxResponse(buf: Buffer, name: string): Response {
  return new Response(new Uint8Array(buf), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
