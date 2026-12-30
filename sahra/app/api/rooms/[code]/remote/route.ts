import { NextResponse } from "next/server";
import { z } from "zod";
import { REMOTE_TOKEN } from "@/lib/game/remote";
import { roomRoute } from "@/lib/server/roomRoute";

const body = z.object({ token: z.string().regex(REMOTE_TOKEN) });

/** Pairs this phone as the host's remote with the one-time code from the TV's QR. */
export async function POST(request: Request, { params }: RouteContext<"/api/rooms/[code]/remote">) {
  const { code } = await params;
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "remote_invalid" }, { status: 400 });
  return roomRoute(code, (svc, c) => svc.pairRemote(c, parsed.data.token));
}
