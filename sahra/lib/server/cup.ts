import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CupView } from "@/lib/cup/api";
import { CHANGE_DAYS, cupWinner, isCountry, rankCup, type CupRow } from "@/lib/game/countryCup";
import { leagueWeek, leagueWeekEnd } from "@/lib/game/leagues";

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The country cup, read with the service role. Only per-country totals are returned. */
export class CupService {
  constructor(
    private db: SupabaseClient,
    private userId: string,
  ) {}

  private async week(week: string) {
    const { data, error } = await this.db.rpc("country_cup", { p_week: week });
    if (error) throw error;
    return rankCup(((data ?? []) as CupRow[]).filter((r) => isCountry(r.country)));
  }

  async view(now = new Date()): Promise<CupView> {
    const week = leagueWeek(now);
    const [standings, last, { data: profile }, { data: myXp }] = await Promise.all([
      this.week(week),
      this.week(addDays(week, -7)),
      this.db.from("profiles").select("country, country_changed_at").eq("id", this.userId).maybeSingle<{ country: string | null; country_changed_at: string | null }>(),
      this.db.rpc("league_week_xp", { p_profile: this.userId, p_week: week }),
    ]);
    const changed = profile?.country_changed_at ? new Date(profile.country_changed_at) : null;
    const until = changed && profile?.country ? new Date(changed.getTime() + CHANGE_DAYS * 86_400_000) : null;
    return {
      week,
      endsAt: leagueWeekEnd(week).toISOString(),
      myCountry: isCountry(profile?.country) ? profile.country : null,
      lockedUntil: until && until > now ? until.toISOString() : null,
      myXp: (myXp as number | null) ?? 0,
      standings,
      lastWinner: cupWinner(last),
    };
  }

  /** Sets the player's country; the DB trigger refuses a change within 30 days of the last one. */
  async setCountry(country: string): Promise<"ok" | "locked"> {
    const { error } = await this.db.from("profiles").update({ country }).eq("id", this.userId);
    if (error) {
      if (error.message.includes("country_locked")) return "locked";
      throw error;
    }
    return "ok";
  }
}
