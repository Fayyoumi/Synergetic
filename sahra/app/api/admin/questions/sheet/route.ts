import { questionsToSheet, QUESTION_WIDTHS, type QuestionRow } from "@/lib/admin/questionSheet";
import { writeXlsx } from "@/lib/admin/xlsx";
import { adminContext } from "@/lib/server/admin";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

/**
 * All trivia questions (every status and language) as an Excel workbook, with choices
 * and the right answer, to edit and upload again (admins only).
 */
export async function GET() {
  const ctx = await adminContext();
  if (!ctx.ok) return ctx.response;
  const rows: QuestionRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await ctx.db
      .from("questions")
      .select("id, lang, category, difficulty, question, options, answer_index, source_url, status, explanation, country_tags")
      .order("id")
      .range(from, from + 999);
    if (error) return Response.json({ ok: false, error: "server_error" }, { status: 500 });
    rows.push(...((data ?? []) as QuestionRow[]));
    if (!data || data.length < 1000) break;
  }
  const names = { ar: ar.categories as Record<string, string>, en: en.categories as Record<string, string> };
  const buf = writeXlsx([{ name: "Trivia questions", rows: questionsToSheet(rows, names), widths: QUESTION_WIDTHS }]);
  return new Response(new Uint8Array(buf), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="sahra-questions-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
