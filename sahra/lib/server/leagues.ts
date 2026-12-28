import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { GROUP_SIZE, leagueAccess, leagueWeek, leagueWeekEnd, rankStandings, tierZones, zoneOf } from "@/lib/game/leagues";
import type { LeagueView } from "@/lib/leagues/api";

type StandingRow = { profile_id: string; display_name: string | null; avatar_color: string | null; xp: number; joined_at: string };

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Weekly leagues, read with the service role for the signed-in player only. */
export class LeagueService {
  constructor(
    private db: SupabaseClient,
    private userId: string,
  ) {}

  async view(now = new Date()): Promise<LeagueView> {
    const week = leagueWeek(now);
    const { data: profile } = await this.db.from("profiles").select("birth_year").eq("id", this.userId).maybeSingle<{ birth_year: number | null }>();
    const access = leagueAccess(profile?.birth_year ?? null, now);
    const base: LeagueView = {
      access,
      tier: 1,
      week,
      endsAt: leagueWeekEnd(week).toISOString(),
      joined: false,
      myXp: 0,
      myRank: null,
      zones: { up: 0, down: 0 },
      standings: [],
      lastWeek: null,
    };
    if (access !== "ok") return base;

    // Joins this week's group if they've earned XP (e.g. they added their birth year after playing),
    // and resolves last week first if the Friday job hasn't run yet.
    const { data: groupId, error } = await this.db.rpc("league_enter", { p_profile: this.userId });
    if (error) throw error;

    const [{ data: lp }, { data: last }] = await Promise.all([
      this.db.from("league_players").select("tier").eq("profile_id", this.userId).maybeSingle<{ tier: number }>(),
      this.db
        .from("league_members")
        .select("result, final_rank, league_groups(tier)")
        .eq("profile_id", this.userId)
        .eq("week_start", addDays(week, -7))
        .not("result", "is", null)
        .maybeSingle<{ result: "up" | "down" | "stay"; final_rank: number; league_groups: { tier: number } | null }>(),
    ]);
    const view: LeagueView = {
      ...base,
      tier: lp?.tier ?? 1,
      lastWeek: last && last.league_groups ? { result: last.result, rank: last.final_rank, tier: last.league_groups.tier } : null,
    };
    if (!groupId) return view;

    const { data: group } = await this.db.from("league_groups").select("tier").eq("id", groupId).single<{ tier: number }>();
    const { data: rows, error: e2 } = await this.db.rpc("league_standings", { p_group: groupId });
    if (e2) throw e2;
    const list = ((rows ?? []) as StandingRow[]).slice(0, GROUP_SIZE);
    const { data: wallets } = await this.db
      .from("wallets")
      .select("profile_id, equipped_frame")
      .in("profile_id", list.map((r) => r.profile_id));
    const frames = new Map((wallets ?? []).map((w: { profile_id: string; equipped_frame: string | null }) => [w.profile_id, w.equipped_frame]));
    const ranked = rankStandings(list.map((r) => ({ ...r, profileId: r.profile_id, joinedAt: r.joined_at })));
    const tier = group?.tier ?? view.tier;
    const n = ranked.length;
    const standings = ranked.map((r) => ({
      rank: r.rank,
      name: r.display_name ?? "?",
      color: r.avatar_color ?? "sunflower",
      frame: frames.get(r.profileId) ?? null,
      xp: r.xp,
      zone: zoneOf(r.rank, n, tier),
      me: r.profileId === this.userId,
    }));
    const mine = standings.find((s) => s.me);
    return { ...view, tier, joined: true, myXp: mine?.xp ?? 0, myRank: mine?.rank ?? null, zones: tierZones(n, tier), standings };
  }
}
