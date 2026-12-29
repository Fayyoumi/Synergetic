import { NextResponse } from "next/server";
import { whoWroteRequest } from "@/lib/rooms/game";
import { gameRoute } from "@/lib/server/gameRoute";
import { WhoWroteGame } from "@/lib/server/whoWroteGame";

/** "Who wrote it?": a phone writes its answer, guesses who wrote the card on screen (or keeps its own), or skips its own card. */
export async function POST(request: Request, { params }: RouteContext<"/api/rooms/[code]/who-wrote">) {
  const { code } = await params;
  const parsed = whoWroteRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  return gameRoute(code, async (svc) => {
    const room = await svc.load(code);
    if (!room || room.game !== "who_wrote") return { ok: false, error: "not_playing" };
    return new WhoWroteGame(svc).act(room, parsed.data);
  });
}
