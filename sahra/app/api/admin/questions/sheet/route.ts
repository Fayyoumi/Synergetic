import { adminContext } from "@/lib/server/admin";
import { contentWorkbook, xlsxResponse } from "@/lib/server/contentWorkbook";

/** All trivia questions (every status and language) as an Excel workbook (admins only). */
export async function GET() {
  const ctx = await adminContext();
  if (!ctx.ok) return ctx.response;
  try {
    return xlsxResponse(await contentWorkbook(ctx.db, ["questions"]), "sahra-questions");
  } catch {
    return Response.json({ ok: false, error: "server_error" }, { status: 500 });
  }
}
