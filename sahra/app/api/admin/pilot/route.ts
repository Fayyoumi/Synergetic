import { NextResponse } from "next/server";
import { summarizeFeedback } from "@/lib/game/feedback";
import { adminContext } from "@/lib/server/admin";
import { pilotFeedback, pilotMetrics, pilotRange } from "@/lib/server/pilot";

/** Pilot go/no-go numbers for a date range (Amman days). Default: the last 30 days. */
export async function GET(request: Request) {
  const ctx = await adminContext();
  if (!ctx.ok) return ctx.response;
  const range = pilotRange(new URL(request.url));
  if (!range) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  let metrics;
  try {
    metrics = await pilotMetrics(ctx.db, range.from, range.to);
  } catch {
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
  // Comments come without names (flagged ones are left out).
  const list = await pilotFeedback(ctx.db, range.from, range.to);
  const feedback = {
    summary: summarizeFeedback(list),
    comments: list
      .filter((r) => r.comment && !r.flagged)
      .slice(0, 30)
      .map((r) => ({ rating: r.rating, comment: r.comment!, code: r.rooms?.code ?? "", at: r.created_at })),
  };
  return NextResponse.json({ ok: true, metrics, feedback });
}
