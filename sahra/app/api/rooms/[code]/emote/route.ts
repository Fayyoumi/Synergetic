import { NextResponse } from "next/server";
import { emoteRequest, roomCode } from "@/lib/rooms/api";
import { serverContext } from "@/lib/server/auth";
import { RoomService } from "@/lib/server/rooms";

const STATUS: Record<string, number> = { not_found: 404, ended: 410, not_seated: 403, emote_not_allowed: 403, emote_too_fast: 429, emotes_off: 409 };

/** A seated player sends a sticker. The server checks it and broadcasts it to the room. */
export async function POST(request: Request, { params }: RouteContext<"/api/rooms/[code]/emote">) {
  const { code } = await params;
  if (!roomCode.safeParse(code).success) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  const parsed = emoteRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  const ctx = await serverContext();
  if (!ctx.ok) return NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status });
  try {
    const result = await new RoomService(ctx.service, ctx.userId).emote(code, parsed.data.emote);
    return NextResponse.json(result, { status: result.ok ? 200 : (STATUS[result.error] ?? 409) });
  } catch (e) {
    console.error("emote", e);
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
}
