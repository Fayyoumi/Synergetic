import { NextResponse } from "next/server";
import { cupPatch } from "@/lib/cup/api";
import { serverContext } from "@/lib/server/auth";
import { CupService } from "@/lib/server/cup";
import { logEvent } from "@/lib/server/events";

/** This week's country cup and the player's own country. */
export async function GET() {
  const ctx = await serverContext();
  if (!ctx.ok) return NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status });
  try {
    return NextResponse.json({ ok: true, cup: await new CupService(ctx.service, ctx.userId).view() });
  } catch (e) {
    console.error("cup", e);
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
}

/** Picks the player's country (once every 30 days). */
export async function PATCH(request: Request) {
  const ctx = await serverContext();
  if (!ctx.ok) return NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status });
  const parsed = cupPatch.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  try {
    const svc = new CupService(ctx.service, ctx.userId);
    if ((await svc.setCountry(parsed.data.country)) === "locked") return NextResponse.json({ ok: false, error: "locked" }, { status: 409 });
    void logEvent("country_set", { country: parsed.data.country }, { profileId: ctx.userId });
    return NextResponse.json({ ok: true, cup: await svc.view() });
  } catch (e) {
    console.error("cup", e);
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
}
