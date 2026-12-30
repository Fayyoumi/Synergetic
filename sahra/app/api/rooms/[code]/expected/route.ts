import { NextResponse } from "next/server";
import { gatheringIsTonight, stillExpected } from "@/lib/game/rsvp";
import { roomCode, type ExpectedView } from "@/lib/rooms/api";
import { serverContext } from "@/lib/server/auth";
import { GroupService } from "@/lib/server/groups";

/**
 * TV lobby on a group's night (host only): members who said they're coming and haven't
 * taken a seat yet, plus how many maybes. Null when it isn't a group's night tonight.
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/rooms/[code]/expected">) {
  const { code } = await params;
  if (!roomCode.safeParse(code).success) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  const ctx = await serverContext();
  if (!ctx.ok) return NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status });
  const { data: room } = await ctx.service
    .from("rooms")
    .select("id, host_profile_id, group_id")
    .eq("code", code)
    .neq("status", "ended")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ id: string; host_profile_id: string | null; group_id: string | null }>();
  if (!room) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  if (room.host_profile_id !== ctx.userId) return NextResponse.json({ ok: false, error: "not_host" }, { status: 403 });
  if (!room.group_id) return NextResponse.json({ ok: true, expected: null satisfies ExpectedView });
  const group = await new GroupService(ctx.service, ctx.userId).detail(room.group_id);
  if (!group || !gatheringIsTonight(group.nextGatheringAt, new Date())) return NextResponse.json({ ok: true, expected: null satisfies ExpectedView });
  const { data: seats } = await ctx.service.from("room_players").select("profile_id").eq("room_id", room.id).is("removed_at", null);
  const seated = new Set((seats ?? []).map((s) => s.profile_id as string));
  const answers = new Map(group.membersList.map((m) => [m.id, m.rsvp]));
  const out = stillExpected(answers, seated);
  const byId = new Map(group.membersList.map((m) => [m.id, m]));
  const expected: ExpectedView = {
    waiting: out.waiting.map((id) => ({ name: byId.get(id)?.name ?? null, color: byId.get(id)?.color ?? "#FFC93C" })),
    arrived: out.arrived,
    maybe: out.maybe,
  };
  return NextResponse.json({ ok: true, expected });
}
