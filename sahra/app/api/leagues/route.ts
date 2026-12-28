import { NextResponse } from "next/server";
import { serverContext } from "@/lib/server/auth";
import { LeagueService } from "@/lib/server/leagues";

/** This week's league for the signed-in player: tier, their group's standings, and last week's result. */
export async function GET() {
  const ctx = await serverContext();
  if (!ctx.ok) return NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status });
  try {
    return NextResponse.json({ ok: true, league: await new LeagueService(ctx.service, ctx.userId).view() });
  } catch (e) {
    console.error("leagues", e);
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
}
