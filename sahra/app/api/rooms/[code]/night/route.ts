import { NextResponse } from "next/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { roomCode } from "@/lib/rooms/api";
import type { NightView } from "@/lib/rooms/night";
import { serverContext } from "@/lib/server/auth";
import { logEvent } from "@/lib/server/events";

/**
 * The night's summary (totals and titles). Available to the host and the
 * players who were there, also after the room has ended.
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/rooms/[code]/night">) {
  const { code } = await params;
  const ctx = await serverContext();
  if (!ctx.ok) return NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status });
  if (!roomCode.safeParse(code).success) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  const db = ctx.service;
  const { data: room } = await db
    .from("rooms")
    .select("id, code, status, host_profile_id, group_id")
    .eq("code", code)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ id: string; code: string; status: NightView["status"]; host_profile_id: string | null; group_id: string | null }>();
  if (!room) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });

  const { data: seats } = await db.from("room_players").select("id, profile_id, display_name, avatar_color").eq("room_id", room.id);
  const mine = seats?.find((s) => s.profile_id === ctx.userId) ?? null;
  if (room.host_profile_id !== ctx.userId && !mine) return NextResponse.json({ ok: false, error: "not_member" }, { status: 403 });

  const [{ data: games }, { data: titles }] = await Promise.all([
    db.from("games").select("id").eq("room_id", room.id).not("ended_at", "is", null),
    db.from("titles").select("id, room_player_id, title_text").eq("room_id", room.id).order("created_at"),
  ]);
  const gameIds = (games ?? []).map((g) => g.id as string);
  const { data: scores } = gameIds.length ? await db.from("scores").select("room_player_id, points").in("game_id", gameIds) : { data: [] };
  const totals = new Map<string, number>();
  for (const s of scores ?? []) totals.set(s.room_player_id as string, (totals.get(s.room_player_id as string) ?? 0) + (s.points as number));
  const nameOf = (id: string) => seats?.find((s) => s.id === id)?.display_name ?? "?";

  const view: NightView = {
    code: room.code,
    status: room.status,
    gamesPlayed: gameIds.length,
    players: (seats ?? [])
      .map((s) => ({ seatId: s.id as string, name: s.display_name as string, color: s.avatar_color as string, points: totals.get(s.id as string) ?? 0 }))
      .sort((a, b) => b.points - a.points),
    titles: (titles ?? []).map((t) => ({ id: t.id as string, seatId: t.room_player_id as string, name: nameOf(t.room_player_id as string), title: t.title_text as string })),
    mySeatId: (mine?.id as string | undefined) ?? null,
    ...(await groupPart(db, room.group_id, (mine?.id as string | undefined) ?? null, ctx.userId)),
    myFeedback: await db
      .from("night_feedback")
      .select("rating, comment")
      .eq("room_id", room.id)
      .eq("profile_id", ctx.userId)
      .maybeSingle<NonNullable<NightView["myFeedback"]>>()
      .then((r) => r.data ?? null),
  };
  return NextResponse.json({ ok: true, night: view });
}

/** On a group's night: the group, and (for its members) their own secret answers. */
async function groupPart(db: SupabaseClient, groupId: string | null, seatId: string | null, userId: string): Promise<Pick<NightView, "group" | "mySecrets">> {
  if (!groupId) return { group: null, mySecrets: [] };
  const [{ data: group }, { count: member }] = await Promise.all([
    db.from("groups").select("id, name").eq("id", groupId).maybeSingle<{ id: string; name: string }>(),
    db.from("group_members").select("group_id", { count: "exact", head: true }).eq("group_id", groupId).eq("profile_id", userId),
  ]);
  if (!group || !seatId || !member) return { group, mySecrets: [] };
  const { data: answers } = await db
    .from("prompt_answers")
    .select("id, answer_text, saved_by_group, prompts(text)")
    .eq("room_player_id", seatId)
    .eq("skipped", false)
    .eq("flagged", false)
    .order("created_at");
  return {
    group,
    mySecrets: (answers ?? []).map((a) => ({
      id: a.id as string,
      prompt: (a.prompts as unknown as { text: string } | null)?.text ?? "",
      answer: a.answer_text as string,
      saved: a.saved_by_group as boolean,
    })),
  };
}

const saveRequest = z.object({ answerId: z.uuid(), saved: z.boolean() });

/** The author keeps (or takes back) one of their own secret answers in the group's memories. */
export async function POST(request: Request, { params }: RouteContext<"/api/rooms/[code]/night">) {
  const { code } = await params;
  const parsed = saveRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !roomCode.safeParse(code).success) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  const ctx = await serverContext();
  if (!ctx.ok) return NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status });
  const db = ctx.service;
  const { data: room } = await db
    .from("rooms")
    .select("id, group_id")
    .eq("code", code)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ id: string; group_id: string | null }>();
  if (!room?.group_id) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  const { data: seat } = await db.from("room_players").select("id").eq("room_id", room.id).eq("profile_id", ctx.userId).maybeSingle<{ id: string }>();
  const { count: member } = await db
    .from("group_members")
    .select("group_id", { count: "exact", head: true })
    .eq("group_id", room.group_id)
    .eq("profile_id", ctx.userId);
  if (!seat || !member) return NextResponse.json({ ok: false, error: "not_member" }, { status: 403 });
  // Only your own, real (not skipped, not flagged) answer from this room.
  const { data: updated, error } = await db
    .from("prompt_answers")
    .update({ saved_by_group: parsed.data.saved })
    .eq("id", parsed.data.answerId)
    .eq("room_player_id", seat.id)
    .eq("skipped", false)
    .eq("flagged", false)
    .select("id");
  if (error) {
    console.error("night save", error);
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
  if (!updated?.length) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  void logEvent(parsed.data.saved ? "memory_saved" : "memory_removed", {}, { profileId: ctx.userId, roomId: room.id });
  return NextResponse.json({ ok: true });
}
