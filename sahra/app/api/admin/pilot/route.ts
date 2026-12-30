import { NextResponse } from "next/server";
import { summarizeFeedback, type Rating } from "@/lib/game/feedback";
import { ammanLocalToIso } from "@/lib/game/groups";
import { adminContext } from "@/lib/server/admin";

const day = /^\d{4}-\d{2}-\d{2}$/;

/** Pilot go/no-go numbers for a date range (Amman days). Default: the last 30 days. */
export async function GET(request: Request) {
  const ctx = await adminContext();
  if (!ctx.ok) return ctx.response;
  const url = new URL(request.url);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Amman" }).format(new Date());
  const to = url.searchParams.get("to") ?? today;
  const from = url.searchParams.get("from") ?? new Date(Date.parse(to) - 29 * 86_400_000).toISOString().slice(0, 10);
  if (!day.test(from) || !day.test(to) || from > to) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  const { data, error } = await ctx.db.rpc("pilot_metrics", { p_from: from, p_to: to });
  if (error) return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  // Feedback after the night, for the same Amman days. Comments come without names (flagged ones are left out).
  const start = ammanLocalToIso(`${from}T00:00`);
  const end = ammanLocalToIso(`${new Date(Date.parse(to) + 86_400_000).toISOString().slice(0, 10)}T00:00`);
  const { data: rows } = await ctx.db
    .from("night_feedback")
    .select("rating, comment, flagged, created_at, rooms(code)")
    .gte("created_at", start!)
    .lt("created_at", end!)
    .order("created_at", { ascending: false })
    .limit(2000);
  const list = (rows ?? []) as unknown as { rating: Rating; comment: string | null; flagged: boolean; created_at: string; rooms: { code: string } | null }[];
  const feedback = {
    summary: summarizeFeedback(list),
    comments: list
      .filter((r) => r.comment && !r.flagged)
      .slice(0, 30)
      .map((r) => ({ rating: r.rating, comment: r.comment!, code: r.rooms?.code ?? "", at: r.created_at })),
  };
  return NextResponse.json({ ok: true, metrics: data, feedback });
}
