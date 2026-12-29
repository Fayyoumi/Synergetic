/**
 * The country cup (كأس الدول, Milestone 20): pure rules.
 *
 * Players may pick their country (one of the Arab League's 22) on their profile. Each league
 * week (Friday → Thursday, Amman) countries are ranked by the average XP their active
 * players earned that week, so a big country can't win just by having more players.
 * A country needs MIN_ACTIVE players with XP that week to be ranked. Only totals per country
 * are ever shown (no names), so it's open to every age. A player can change country once
 * every CHANGE_DAYS days (DB trigger), so nobody hops to whoever is winning.
 */

export const COUNTRIES = ["JO", "PS", "SA", "AE", "KW", "QA", "BH", "OM", "YE", "IQ", "SY", "LB", "EG", "SD", "LY", "TN", "DZ", "MA", "MR", "SO", "DJ", "KM"] as const;
export type Country = (typeof COUNTRIES)[number];
export const isCountry = (c: unknown): c is Country => typeof c === "string" && (COUNTRIES as readonly string[]).includes(c);

export const MIN_ACTIVE = 3;
export const CHANGE_DAYS = 30;

export type CupRow = { country: Country; players: number; xp: number };
export type CupStanding = CupRow & { average: number; rank: number | null };

/** Ranked countries first (by average, then total XP, then more players, then code), then the ones with too few players. */
export function rankCup(rows: readonly CupRow[]): CupStanding[] {
  const withAvg = rows.filter((r) => r.players > 0).map((r) => ({ ...r, average: Math.round(r.xp / r.players) }));
  const ranked = withAvg
    .filter((r) => r.players >= MIN_ACTIVE)
    .sort((a, b) => b.average - a.average || b.xp - a.xp || b.players - a.players || a.country.localeCompare(b.country));
  const rest = withAvg.filter((r) => r.players < MIN_ACTIVE).sort((a, b) => b.players - a.players || b.xp - a.xp || a.country.localeCompare(b.country));
  let rank = 0;
  let prev: number | null = null;
  const out: CupStanding[] = ranked.map((r, i) => {
    if (r.average !== prev) rank = i + 1;
    prev = r.average;
    return { ...r, rank };
  });
  return [...out, ...rest.map((r) => ({ ...r, rank: null }))];
}

/** The week's winner: the only country at rank 1 (no winner on a tie, or if nobody qualified). */
export function cupWinner(standings: readonly CupStanding[]): Country | null {
  const top = standings.filter((s) => s.rank === 1);
  return top.length === 1 ? top[0].country : null;
}
