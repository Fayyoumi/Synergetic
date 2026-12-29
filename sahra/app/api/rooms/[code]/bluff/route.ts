import { NextResponse } from "next/server";
import { bluffRequest } from "@/lib/rooms/game";
import { BluffGame } from "@/lib/server/bluffGame";
import { gameRoute } from "@/lib/server/gameRoute";

/** "True or made up?": a phone writes its fake answer, or picks the answer it thinks is real. */
export async function POST(request: Request, { params }: RouteContext<"/api/rooms/[code]/bluff">) {
  const { code } = await params;
  const parsed = bluffRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  return gameRoute(code, async (svc) => {
    const room = await svc.load(code);
    if (!room || room.game !== "bluff") return { ok: false, error: "not_playing" };
    return new BluffGame(svc).act(room, parsed.data);
  });
}
