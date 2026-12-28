import { NextResponse } from "next/server";
import { mafiaActRequest } from "@/lib/rooms/game";
import { gameRoute } from "@/lib/server/gameRoute";
import { MafiaGame } from "@/lib/server/mafiaGame";

/** Mafia: a phone's night choice or day vote (one per phase; checked against that player's role). */
export async function POST(request: Request, { params }: RouteContext<"/api/rooms/[code]/act">) {
  const { code } = await params;
  const parsed = mafiaActRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  return gameRoute(code, async (svc) => {
    const room = await svc.load(code);
    if (!room || room.game !== "mafia") return { ok: false, error: "not_playing" };
    return new MafiaGame(svc).act(room, parsed.data);
  });
}
