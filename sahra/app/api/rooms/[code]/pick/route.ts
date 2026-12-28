import { NextResponse } from "next/server";
import { knowMePickRequest } from "@/lib/rooms/game";
import { gameRoute } from "@/lib/server/gameRoute";
import { KnowMeGame } from "@/lib/server/knowMeGame";

/** "Do you know me?": a phone's pick (the hot seat's answer or a guess), one per round. */
export async function POST(request: Request, { params }: RouteContext<"/api/rooms/[code]/pick">) {
  const { code } = await params;
  const parsed = knowMePickRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  return gameRoute(code, async (svc) => {
    const room = await svc.load(code);
    if (!room || room.game !== "know_me") return { ok: false, error: "not_playing" };
    return new KnowMeGame(svc).pick(room, parsed.data);
  });
}
