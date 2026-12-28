/**
 * Weekly leagues (spec section 13, Phase 2): Bronze → Silver → Gold → Diamond → Legend,
 * groups of up to 30, the top 5 go up and the bottom 5 go down every Friday.
 *
 * A league week runs Friday 00:00 → Thursday 24:00, Amman time (Friday starts the weekend in
 * Jordan, so a new week starts with the gatherings). League points are the XP earned that week,
 * from every game (solo and rooms). Pure functions; the database mirrors them
 * (`league_week`, `league_resolve` in 20261231000000_leagues.sql).
 */
import { STREAK_TIME_ZONE, localDate } from "./dayStreak";

export const TIERS = ["bronze", "silver", "gold", "diamond", "legend"] as const;
export type Tier = (typeof TIERS)[number];
/** Tiers are stored as 1..5. */
export const tierName = (n: number): Tier => TIERS[Math.min(Math.max(n, 1), TIERS.length) - 1];

export const GROUP_SIZE = 30;
export const ZONE_MAX = 5;

/**
 * How many go up and down in a group of n. A full group: 5 and 5 (as specified).
 * A small group (the pilot will have many) moves a third each way, so they never overlap,
 * and a lone player still goes up: up = min(5, ceil(n/3)), down = min(5, floor(n/3)).
 */
export function zoneSizes(n: number): { up: number; down: number } {
  if (n <= 0) return { up: 0, down: 0 };
  return { up: Math.min(ZONE_MAX, Math.ceil(n / 3)), down: Math.min(ZONE_MAX, Math.floor(n / 3)) };
}

/** The zones that apply in a tier: nobody goes up from Legend or down from Bronze. */
export function tierZones(n: number, tier: number): { up: number; down: number } {
  const z = zoneSizes(n);
  return { up: tier < TIERS.length ? z.up : 0, down: tier > 1 ? z.down : 0 };
}

export type Zone = "up" | "down" | "stay";
/** Zone for a 1-based rank. Nobody goes above Legend or below Bronze. */
export function zoneOf(rank: number, n: number, tier: number): Zone {
  const { up, down } = zoneSizes(n);
  if (rank <= up && tier < TIERS.length) return "up";
  if (rank > n - down && rank > up && tier > 1) return "down";
  return "stay";
}

export type Standing = { profileId: string; xp: number; joinedAt: string };
/** Most XP first; on a tie, whoever joined the group first. */
export function rankStandings<T extends Standing>(rows: readonly T[]): (T & { rank: number })[] {
  return [...rows]
    .sort((a, b) => b.xp - a.xp || a.joinedAt.localeCompare(b.joinedAt) || a.profileId.localeCompare(b.profileId))
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The Friday (YYYY-MM-DD, Amman) that starts the league week containing `at`. */
export function leagueWeek(at: Date, timeZone = STREAK_TIME_ZONE): string {
  const day = localDate(at, timeZone);
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = Sunday … 5 = Friday
  return addDays(day, -((dow - 5 + 7) % 7));
}

/** When the week starting `week` ends (next Friday 00:00 in Amman), as a UTC instant. */
export function leagueWeekEnd(week: string, timeZone = STREAK_TIME_ZONE): Date {
  const next = addDays(week, 7);
  // Amman midnight of `next`: find the UTC offset at that moment.
  const guess = new Date(`${next}T00:00:00Z`);
  const local = new Date(guess.toLocaleString("en-US", { timeZone }));
  const utc = new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(guess.getTime() - (local.getTime() - utc.getTime()));
}

/** Public leagues are 18+ only (spec section 9); the same year rule as the shop. */
export type LeagueAccess = "ok" | "needs_birth_year" | "minor";
export function leagueAccess(birthYear: number | null, now = new Date()): LeagueAccess {
  if (birthYear == null) return "needs_birth_year";
  return now.getFullYear() - birthYear <= 18 ? "minor" : "ok";
}

/** Days and hours left in a week, for "ينتهي بعد ٢ يوم ٥ ساعات". */
export function timeLeft(end: Date, now: Date): { days: number; hours: number } {
  const ms = Math.max(0, end.getTime() - now.getTime());
  const hours = Math.floor(ms / 3_600_000);
  return { days: Math.floor(hours / 24), hours: hours % 24 };
}
