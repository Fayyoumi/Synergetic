/** Daily play streak on the profile ("N days in a row"). Pure. */

export const STREAK_TIME_ZONE = "Asia/Amman";

/** Calendar date (YYYY-MM-DD) in Amman for a timestamp. */
export function localDate(at: Date, timeZone = STREAK_TIME_ZONE): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
}

function daysBetween(from: string, to: string): number {
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
  const b = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

export type DayStreak = { current: number; longest: number; lastPlayedOn: string | null };

/**
 * Streak freezes ("الترمس", Milestone 15): a freeze covers one missed day. Players hold at
 * most MAX_FREEZES. They are used only when the player comes back and every missed day can be
 * covered; a gap too long for the freezes held resets the streak and keeps the freezes.
 * A covered day counts as a streak day, so the streak's start date never moves
 * (the shop's streak rewards are keyed by it).
 */
export const MAX_FREEZES = 2;

export type StreakUpdate = DayStreak & { freezesUsed: number };

/** Updates the streak after a game finished on `today`, using up to `freezes` freezes. */
export function nextDayStreak(prev: DayStreak, today: string, freezes = 0): StreakUpdate {
  let current: number;
  let freezesUsed = 0;
  if (prev.lastPlayedOn === null) current = 1;
  else {
    const gap = daysBetween(prev.lastPlayedOn, today);
    if (gap <= 0) current = Math.max(1, prev.current); // same day (or clock skew)
    else if (gap === 1) current = prev.current + 1;
    else if (prev.current > 0 && gap - 1 <= freezes) {
      freezesUsed = gap - 1;
      current = prev.current + gap;
    } else current = 1;
  }
  return { current, longest: Math.max(prev.longest, current), lastPlayedOn: today, freezesUsed };
}

/** The streak as it stands today: it lapses once more days were missed than freezes can cover. */
export function visibleDayStreak(prev: DayStreak, today: string, freezes = 0): number {
  if (!prev.lastPlayedOn) return 0;
  return daysBetween(prev.lastPlayedOn, today) <= 1 + freezes ? prev.current : 0;
}

/** Days missed since the last game (0 if the player played today or yesterday). */
export function missedDays(prev: DayStreak, today: string): number {
  if (!prev.lastPlayedOn || prev.current === 0) return 0;
  return Math.max(0, daysBetween(prev.lastPlayedOn, today) - 1);
}
