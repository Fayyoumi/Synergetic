import { NextResponse } from "next/server";
import { ADMIN_TYPES, type AdminType } from "@/lib/admin/content";
import { READINESS, readiness } from "@/lib/admin/readiness";
import { adminContext } from "@/lib/server/admin";

/** Pilot readiness: approved and draft Arabic content per game (admins only). */
export async function GET() {
  const ctx = await adminContext();
  if (!ctx.ok) return ctx.response;
  const types = [...new Set(READINESS.map((i) => i.type))];
  const counts: Partial<Record<AdminType, { approved: number; drafts: number }>> = {};
  try {
    await Promise.all(
      types.map(async (type) => {
        const count = async (status: "approved" | "draft") => {
          let q = ctx.db.from(ADMIN_TYPES[type].table).select("id", { count: "exact", head: true }).eq("status", status).eq("lang", "ar");
          if (type === "traits") q = q.eq("banned", false);
          const { count: n, error } = await q;
          if (error) throw error;
          return n ?? 0;
        };
        counts[type] = { approved: await count("approved"), drafts: await count("draft") };
      }),
    );
  } catch {
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, readiness: readiness(counts) });
}
