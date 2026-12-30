import { NextResponse } from "next/server";
import { z } from "zod";
import blocklist from "@/content/blocklist.json";
import { createTextFilter } from "@/lib/content/textFilter";
import { cleanComment, FEEDBACK_COMMENT_MAX, RATINGS } from "@/lib/game/feedback";
import { roomCode } from "@/lib/rooms/api";
import { serverContext } from "@/lib/server/auth";
import { logEvent } from "@/lib/server/events";

const filter = createTextFilter(blocklist);
const body = z.object({ rating: z.enum(RATINGS), comment: z.string().max(FEEDBACK_COMMENT_MAX * 2).nullable().optional() });

/** "How was the night?": the host or someone who was seated rates it once (sending again updates it). */
export async function POST(request: Request, { params }: RouteContext<"/api/rooms/[code]/feedback">) {
  const { code } = await params;
  const ctx = await serverContext();
  if (!ctx.ok) return NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!roomCode.safeParse(code).success || !parsed.success) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  const db = ctx.service;
  const { data: room } = await db
    .from("rooms")
    .select("id, host_profile_id")
    .eq("code", code)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ id: string; host_profile_id: string | null }>();
  if (!room) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  if (room.host_profile_id !== ctx.userId) {
    const { count } = await db.from("room_players").select("id", { count: "exact", head: true }).eq("room_id", room.id).eq("profile_id", ctx.userId);
    if (!count) return NextResponse.json({ ok: false, error: "not_member" }, { status: 403 });
  }
  const raw = cleanComment(parsed.data.comment);
  const checked = raw ? filter(raw) : null;
  const { error } = await db.from("night_feedback").upsert(
    {
      room_id: room.id,
      profile_id: ctx.userId,
      rating: parsed.data.rating,
      comment: checked?.text ?? null,
      flagged: checked?.flagged ?? false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "room_id,profile_id" },
  );
  if (error) return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  void logEvent("night_rated", { rating: parsed.data.rating, comment: !!raw }, { profileId: ctx.userId, roomId: room.id });
  return NextResponse.json({ ok: true });
}
