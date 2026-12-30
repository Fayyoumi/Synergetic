import { UPLOAD_KINDS } from "@/lib/admin/content";
import { adminContext } from "@/lib/server/admin";
import { contentWorkbook, xlsxResponse } from "@/lib/server/contentWorkbook";

/** All uploadable content in one Excel workbook, one sheet per type (admins only; banned traits left out). */
export async function GET() {
  const ctx = await adminContext();
  if (!ctx.ok) return ctx.response;
  try {
    return xlsxResponse(await contentWorkbook(ctx.db, UPLOAD_KINDS), "sahra-content");
  } catch {
    return Response.json({ ok: false, error: "server_error" }, { status: 500 });
  }
}
