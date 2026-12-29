import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { localDate, nextDayStreak, visibleDayStreak } from "@/lib/game/dayStreak";
import { logEvent } from "./events";

export type SoloFinishContext = {
  /** First game ever (for the `first_round` badge). */
  isFirstGame: boolean;
  /** The day streak as it will show after this game. */
  dayStreak: number;
  /** Streak freezes this finish uses. */
  freezesUsed: number;
};

/**
 * Shared end of every solo game (trivia, "Name them all"): works out the day streak
 * (using streak freezes), lets the caller build the finished progress, then saves the
 * score, XP, badges and streak in one transaction (`solo_finish`).
 * Returns the finished progress, or null if the game was already finished.
 */
export async function finishSoloGame<P>(
  db: SupabaseClient,
  userId: string,
  game: { id: string; version: number },
  now: number,
  build: (ctx: SoloFinishContext) => { progress: P; points: number; xp: number; badges: string[] },
): Promise<P | null> {
  const [{ count }, { data: profile }, { data: wallet }] = await Promise.all([
    db.from("scores").select("id", { count: "exact", head: true }).eq("profile_id", userId),
    db
      .from("profiles")
      .select("current_streak, longest_streak, last_played_on")
      .eq("id", userId)
      .single<{ current_streak: number; longest_streak: number; last_played_on: string | null }>(),
    db.from("wallets").select("streak_freezes").eq("profile_id", userId).maybeSingle<{ streak_freezes: number }>(),
  ]);
  const today = localDate(new Date(now));
  const streak = nextDayStreak(
    { current: profile?.current_streak ?? 0, longest: profile?.longest_streak ?? 0, lastPlayedOn: profile?.last_played_on ?? null },
    today,
    wallet?.streak_freezes ?? 0,
  );
  const out = build({ isFirstGame: (count ?? 0) === 0, dayStreak: visibleDayStreak(streak, today), freezesUsed: streak.freezesUsed });
  const { data, error } = await db.rpc("solo_finish", {
    p_game: game.id,
    p_version: game.version,
    p_progress: out.progress,
    p_points: out.points,
    p_xp: out.xp,
    p_badges: out.badges,
    p_current_streak: streak.current,
    p_longest_streak: streak.longest,
    p_played_on: today,
    p_freezes_used: streak.freezesUsed,
  });
  if (error) throw error;
  if (data !== true) return null;
  if (streak.freezesUsed > 0) void logEvent("streak_frozen", { freezes: streak.freezesUsed, streak: streak.current }, { profileId: userId });
  return out.progress;
}
