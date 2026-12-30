import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import blocklist from "@/content/blocklist.json";
import { createTextFilter } from "@/lib/content/textFilter";
import { checkGathering, checkJoin, cleanGroupName, MAX_GROUPS, MAX_MEMBERS, MAX_OWNED } from "@/lib/game/groups";
import type { GroupAction, GroupDetail, GroupErrorCode, GroupInvite, GroupSummary } from "@/lib/groups/api";
import { groupBoard } from "@/lib/game/groupBoard";
import { canRsvp, currentAnswers, tallyRsvp, type Rsvp, type RsvpRow } from "@/lib/game/rsvp";
import { logEvent } from "./events";
import { approvedPrompts } from "./whoGame";
import type { PromptItem } from "@/lib/rooms/game";

const filter = createTextFilter(blocklist);

type GroupRow = { id: string; name: string; owner_id: string | null; next_gathering_at: string | null; invite_token: string };
type Outcome<T> = { ok: true; value: T } | { ok: false; error: GroupErrorCode };
const fail = <T>(error: GroupErrorCode): Outcome<T> => ({ ok: false, error });
const ok = <T>(value: T): Outcome<T> => ({ ok: true, value });

/** Groups, read and written with the service role after checking the caller's membership. */
export class GroupService {
  constructor(
    private db: SupabaseClient,
    private userId: string,
  ) {}

  async list(): Promise<GroupSummary[]> {
    const { data: mine, error } = await this.db.from("group_members").select("group_id").eq("profile_id", this.userId);
    if (error) throw error;
    const ids = (mine ?? []).map((m) => m.group_id as string);
    if (!ids.length) return [];
    const [{ data: groups }, { data: members }, { data: rsvps }] = await Promise.all([
      this.db.from("groups").select("id, name, owner_id, next_gathering_at").in("id", ids).order("created_at"),
      this.db.from("group_members").select("group_id, profile_id").in("group_id", ids),
      this.db.from("gathering_rsvps").select("group_id, profile_id, answer, gathering_at").in("group_id", ids),
    ]);
    const byGroup = new Map<string, string[]>();
    for (const m of members ?? []) byGroup.set(m.group_id as string, [...(byGroup.get(m.group_id as string) ?? []), m.profile_id as string]);
    type R = { group_id: string; profile_id: string; answer: Rsvp; gathering_at: string };
    return ((groups ?? []) as Omit<GroupRow, "invite_token">[]).map((g) => {
      const memberIds = byGroup.get(g.id) ?? [this.userId];
      const answers = currentAnswers(
        ((rsvps ?? []) as R[]).filter((r) => r.group_id === g.id).map((r) => ({ profileId: r.profile_id, answer: r.answer, gatheringAt: r.gathering_at })),
        g.next_gathering_at,
        memberIds,
      );
      return this.summary(g, memberIds.length, answers);
    });
  }

  async detail(id: string): Promise<GroupDetail | null> {
    const group = await this.load(id);
    if (!group || !(await this.isMember(id))) return null;
    const [{ data: members }, { data: titles }, { count: nights }] = await Promise.all([
      this.db
        .from("group_members")
        .select("profile_id, role, joined_at, profiles(display_name, avatar_color)")
        .eq("group_id", id)
        .order("joined_at"),
      this.db
        .from("titles")
        .select("title_text, created_at, room_players(display_name)")
        .eq("group_id", id)
        .order("created_at", { ascending: false })
        .limit(60),
      this.db.from("rooms").select("id", { count: "exact", head: true }).eq("group_id", id),
    ]);
    type MemberRow = { profile_id: string; role: string; profiles: { display_name: string | null; avatar_color: string } | null };
    type TitleRow = { title_text: string; created_at: string; room_players: { display_name: string } | null };
    const rows = (members ?? []) as unknown as MemberRow[];
    // Guests who never set a profile name go by the name they last sat down with.
    const unnamed = rows.filter((m) => !m.profiles?.display_name).map((m) => m.profile_id);
    const seatNames = new Map<string, string>();
    if (unnamed.length) {
      const { data: seats } = await this.db
        .from("room_players")
        .select("profile_id, display_name")
        .in("profile_id", unnamed)
        .order("joined_at", { ascending: false })
        .limit(200);
      for (const s of seats ?? []) if (!seatNames.has(s.profile_id as string)) seatNames.set(s.profile_id as string, s.display_name as string);
    }
    const { data: rsvpRows } = await this.db.from("gathering_rsvps").select("profile_id, answer, gathering_at").eq("group_id", id);
    const answers = currentAnswers(
      ((rsvpRows ?? []) as { profile_id: string; answer: Rsvp; gathering_at: string }[]).map(
        (r): RsvpRow => ({ profileId: r.profile_id, answer: r.answer, gatheringAt: r.gathering_at }),
      ),
      group.next_gathering_at,
      rows.map((m) => m.profile_id),
    );
    const membersList = rows.map((m) => ({
      id: m.profile_id,
      name: m.profiles?.display_name || seatNames.get(m.profile_id) || null,
      color: m.profiles?.avatar_color ?? "#FFC93C",
      isOwner: m.role === "owner",
      isMe: m.profile_id === this.userId,
      rsvp: answers.get(m.profile_id) ?? null,
    }));
    return {
      ...this.summary(group, membersList.length, answers),
      inviteToken: group.invite_token,
      membersList,
      titles: ((titles ?? []) as unknown as TitleRow[]).map((t) => ({ title: t.title_text, name: t.room_players?.display_name ?? "…", at: t.created_at })),
      memories: await this.memories(id, rows.map((m) => m.profile_id)),
      nights: nights ?? 0,
      rsvp: { ...tallyRsvp(answers), mine: answers.get(this.userId) ?? null, open: canRsvp(group.next_gathering_at, new Date()) },
      board: await this.board(id, rows.map((m) => m.profile_id)),
    };
  }

  /** The group's leaderboard: points, games and titles from the group's nights, current members only. */
  private async board(groupId: string, memberIds: string[]): Promise<GroupDetail["board"]> {
    const { data: rooms } = await this.db.from("rooms").select("id").eq("group_id", groupId);
    const roomIds = (rooms ?? []).map((r) => r.id as string);
    if (!roomIds.length || !memberIds.length) return groupBoard(memberIds, [], []);
    const { data: games } = await this.db.from("games").select("id").in("room_id", roomIds);
    const gameIds = (games ?? []).map((g) => g.id as string);
    const [{ data: scores }, { data: titles }] = await Promise.all([
      gameIds.length
        ? this.db.from("scores").select("profile_id, game_id, points").in("game_id", gameIds).in("profile_id", memberIds).limit(10_000)
        : Promise.resolve({ data: [] as { profile_id: string; game_id: string; points: number }[] }),
      this.db.from("titles").select("room_players!inner(profile_id)").eq("group_id", groupId).in("room_players.profile_id", memberIds).limit(5_000),
    ]);
    return groupBoard(
      memberIds,
      ((scores ?? []) as { profile_id: string; game_id: string; points: number }[]).map((r) => ({ profileId: r.profile_id, gameId: r.game_id, points: r.points })),
      ((titles ?? []) as unknown as { room_players: { profile_id: string } }[]).map((t) => t.room_players.profile_id),
    );
  }

  /** Answers kept by their authors from the group's nights; only authors who are still members. */
  private async memories(groupId: string, memberIds: string[]): Promise<GroupDetail["memories"]> {
    const { data: rooms } = await this.db.from("rooms").select("id").eq("group_id", groupId);
    const roomIds = (rooms ?? []).map((r) => r.id as string);
    if (!roomIds.length || !memberIds.length) return [];
    const { data } = await this.db
      .from("prompt_answers")
      .select("answer_text, created_at, prompts(text), room_players!inner(display_name, profile_id)")
      .in("room_id", roomIds)
      .eq("saved_by_group", true)
      .eq("flagged", false)
      .in("room_players.profile_id", memberIds)
      .order("created_at", { ascending: false })
      .limit(60);
    type Row = { answer_text: string; created_at: string; prompts: { text: string } | null; room_players: { display_name: string } };
    return ((data ?? []) as unknown as Row[]).map((m) => ({ prompt: m.prompts?.text ?? "", answer: m.answer_text, name: m.room_players.display_name, at: m.created_at }));
  }

  async invite(token: string): Promise<GroupInvite | null> {
    const { data: group } = await this.db.from("groups").select("id, name").eq("invite_token", token).maybeSingle<{ id: string; name: string }>();
    if (!group) return null;
    const members = await this.memberCount(group.id);
    return { groupId: group.id, name: group.name, members, isMember: await this.isMember(group.id), full: members >= MAX_MEMBERS };
  }

  async act(a: GroupAction): Promise<Outcome<string | null>> {
    switch (a.action) {
      case "create": {
        const name = this.name(a.name);
        if (!name.ok) return name;
        const [{ count: owned }, { count: groups }] = await Promise.all([
          this.db.from("groups").select("id", { count: "exact", head: true }).eq("owner_id", this.userId),
          this.db.from("group_members").select("group_id", { count: "exact", head: true }).eq("profile_id", this.userId),
        ]);
        if ((owned ?? 0) >= MAX_OWNED || (groups ?? 0) >= MAX_GROUPS) return fail("too_many");
        const { data, error } = await this.db.from("groups").insert({ name: name.value, owner_id: this.userId }).select("id").single<{ id: string }>();
        if (error) throw error;
        void logEvent("group_created", {}, { profileId: this.userId });
        return ok(data.id);
      }
      case "rename": {
        const owner = await this.ownerCheck(a.id);
        if (!owner.ok) return owner;
        const name = this.name(a.name);
        if (!name.ok) return name;
        await this.db.from("groups").update({ name: name.value }).eq("id", a.id);
        return ok(a.id);
      }
      case "rsvp": {
        const group = await this.load(a.id);
        if (!group || !(await this.isMember(a.id))) return fail("not_found");
        if (!canRsvp(group.next_gathering_at, new Date())) return fail("no_gathering");
        await this.db.from("gathering_rsvps").upsert(
          { group_id: a.id, profile_id: this.userId, gathering_at: group.next_gathering_at, answer: a.answer, updated_at: new Date().toISOString() },
          { onConflict: "group_id,profile_id" },
        );
        void logEvent("gathering_rsvp", { answer: a.answer }, { profileId: this.userId });
        return ok(a.id);
      }
      case "schedule": {
        const owner = await this.ownerCheck(a.id);
        if (!owner.ok) return owner;
        if (a.at) {
          const check = checkGathering(new Date(a.at), new Date());
          if (check !== "ok") return fail(check);
        }
        await this.db.from("groups").update({ next_gathering_at: a.at }).eq("id", a.id);
        if (a.at) void logEvent("gathering_scheduled", {}, { profileId: this.userId });
        return ok(a.id);
      }
      case "remove_member": {
        const owner = await this.ownerCheck(a.id);
        if (!owner.ok) return owner;
        if (a.profileId === this.userId) return fail("bad_request");
        await this.db.from("group_members").delete().eq("group_id", a.id).eq("profile_id", a.profileId);
        return ok(a.id);
      }
      case "leave": {
        if (!(await this.isMember(a.id))) return fail("not_found");
        // A trigger hands the group to the longest-standing member, or removes it if empty.
        await this.db.from("group_members").delete().eq("group_id", a.id).eq("profile_id", this.userId);
        return ok(null);
      }
      case "delete": {
        const owner = await this.ownerCheck(a.id);
        if (!owner.ok) return owner;
        await this.db.from("groups").delete().eq("id", a.id);
        return ok(null);
      }
      case "join": {
        const { data: group } = await this.db.from("groups").select("id").eq("invite_token", a.token).maybeSingle<{ id: string }>();
        if (!group) return fail("not_found");
        return this.join(group.id, "invite");
      }
      case "join_room": {
        // Only someone who was at this group's night (seated or hosting) can join from it.
        const { data: room } = await this.db
          .from("rooms")
          .select("id, group_id, host_profile_id")
          .eq("code", a.code)
          .neq("status", "ended")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle<{ id: string; group_id: string | null; host_profile_id: string | null }>();
        if (!room?.group_id) return fail("not_found");
        if (room.host_profile_id !== this.userId) {
          const { count } = await this.db
            .from("room_players")
            .select("id", { count: "exact", head: true })
            .eq("room_id", room.id)
            .eq("profile_id", this.userId)
            .is("removed_at", null);
          if (!count) return fail("not_found");
        }
        return this.join(room.group_id, "room");
      }
    }
  }

  // ------------------------------------------------------------- early secret prompts

  /**
   * The secret prompts for the group's next night, answered ahead from the group page.
   * Family prompts only (the night's mood isn't known yet). Answers stay private and
   * move into the room when the group's night starts "Who among us?".
   */
  async earlyPrompts(groupId: string, locale: "ar" | "en"): Promise<PromptItem[] | null> {
    if (!(await this.isMember(groupId))) return null;
    const list = await approvedPrompts(this.db, "family", locale);
    const { data: done } = await this.db
      .from("group_prompt_answers")
      .select("prompt_id, skipped")
      .eq("group_id", groupId)
      .eq("profile_id", this.userId);
    const status = new Map((done ?? []).map((d) => [d.prompt_id as string, d.skipped ? "skipped" : "answered"]));
    return list.map((p) => ({ id: p.id, text: p.text, status: (status.get(p.id) as PromptItem["status"]) ?? "pending" }));
  }

  async answerEarly(
    groupId: string,
    locale: "ar" | "en",
    input: { promptId: string; answer?: string; skip: boolean },
  ): Promise<{ ok: true; prompts: PromptItem[]; masked: boolean } | { ok: false; error: "not_found" | "bad_request" }> {
    const list = await this.earlyPrompts(groupId, locale);
    if (!list) return { ok: false, error: "not_found" };
    if (!list.some((p) => p.id === input.promptId)) return { ok: false, error: "bad_request" };
    const text = (input.answer ?? "").trim();
    if (!input.skip && !text) return { ok: false, error: "bad_request" };
    const filtered = input.skip ? { text: "", flagged: false } : filter(text);
    const { error } = await this.db.from("group_prompt_answers").upsert(
      {
        group_id: groupId,
        profile_id: this.userId,
        prompt_id: input.promptId,
        answer_text: filtered.text,
        flagged: filtered.flagged,
        skipped: input.skip,
        created_at: new Date().toISOString(),
        delete_after: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      },
      { onConflict: "group_id,profile_id,prompt_id" },
    );
    if (error) throw error;
    void logEvent(input.skip ? "prompt_skipped" : "prompt_answered", { prompt_id: input.promptId, flagged: filtered.flagged, early: true }, { profileId: this.userId });
    return { ok: true, prompts: (await this.earlyPrompts(groupId, locale))!, masked: filtered.flagged };
  }

  /** May this player link a room to the group? Any member may host the group's night. */
  async isMember(groupId: string): Promise<boolean> {
    const { count } = await this.db
      .from("group_members")
      .select("group_id", { count: "exact", head: true })
      .eq("group_id", groupId)
      .eq("profile_id", this.userId);
    return (count ?? 0) > 0;
  }

  private async join(groupId: string, via: "invite" | "room"): Promise<Outcome<string | null>> {
    const [members, { count: mine }, isMember] = await Promise.all([
      this.memberCount(groupId),
      this.db.from("group_members").select("group_id", { count: "exact", head: true }).eq("profile_id", this.userId),
      this.isMember(groupId),
    ]);
    const check = checkJoin({ isMember, members, myGroups: mine ?? 0 });
    if (check === "member") return ok(groupId);
    if (check !== "ok") return fail(check);
    const { data, error } = await this.db.rpc("group_join", { p_group: groupId, p_profile: this.userId, p_max: MAX_MEMBERS });
    if (error) throw error;
    if (data === "full") return fail("full");
    if (data === "not_found") return fail("not_found");
    if (data === "ok") void logEvent("group_joined", { via }, { profileId: this.userId });
    return ok(groupId);
  }

  private name(input: string): Outcome<string> {
    const name = cleanGroupName(input);
    if (!name) return fail("bad_name");
    if (filter(name).flagged) return fail("name_not_allowed");
    return ok(name);
  }

  private async ownerCheck(id: string): Promise<Outcome<GroupRow>> {
    const group = await this.load(id);
    if (!group || !(await this.isMember(id))) return fail("not_found");
    if (group.owner_id !== this.userId) return fail("not_owner");
    return ok(group);
  }

  private async load(id: string): Promise<GroupRow | null> {
    const { data } = await this.db.from("groups").select("id, name, owner_id, next_gathering_at, invite_token").eq("id", id).maybeSingle<GroupRow>();
    return data;
  }

  private async memberCount(id: string): Promise<number> {
    const { count } = await this.db.from("group_members").select("group_id", { count: "exact", head: true }).eq("group_id", id);
    return count ?? 0;
  }

  private summary(g: Pick<GroupRow, "id" | "name" | "owner_id" | "next_gathering_at">, members: number, answers: Map<string, Rsvp | null>): GroupSummary {
    return {
      id: g.id,
      name: g.name,
      isOwner: g.owner_id === this.userId,
      members,
      nextGatheringAt: g.next_gathering_at,
      rsvpGoing: tallyRsvp(answers).going,
      myRsvp: answers.get(this.userId) ?? null,
      rsvpOpen: canRsvp(g.next_gathering_at, new Date()),
    };
  }
}
