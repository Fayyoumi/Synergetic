/**
 * Player levels, derived from total XP (pure; no React or Next imports).
 *
 * Level 1 starts at 0 XP. Going from level L to L+1 costs 100 + 50 × (L − 1) XP,
 * so early levels come quickly (a classic round earns about 50–200 XP) and later
 * ones take longer. Levels are never stored: they're always computed from
 * `profiles.total_xp`, so changing the curve never needs a migration.
 */

export const MAX_LEVEL = 100;

/** XP needed to go from `level` to `level + 1`. */
export function xpForNextLevel(level: number): number {
  return 100 + 50 * (Math.max(1, level) - 1);
}

/** Total XP at which `level` starts (level 1 = 0). */
export function levelStartXp(level: number): number {
  const n = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level))) - 1;
  return 100 * n + 25 * n * (n - 1);
}

export type LevelInfo = {
  level: number;
  /** XP earned inside the current level. */
  intoLevel: number;
  /** XP the current level needs in total (0 at the max level). */
  levelSize: number;
  /** XP still needed for the next level (0 at the max level). */
  toNext: number;
  /** 0–1 progress through the current level (1 at the max level). */
  progress: number;
  rank: Rank;
};

/** Rank bands, shown next to the level number. Names live in messages (`levels.ranks.*`). */
export const RANKS = ["newcomer", "regular", "star", "expert", "legend", "king"] as const;
export type Rank = (typeof RANKS)[number];
const RANK_FROM: Record<Rank, number> = { newcomer: 1, regular: 5, star: 10, expert: 20, legend: 35, king: 50 };

export function rankFor(level: number): Rank {
  let r: Rank = "newcomer";
  for (const k of RANKS) if (level >= RANK_FROM[k]) r = k;
  return r;
}

export function levelFor(totalXp: number): LevelInfo {
  const xp = Math.max(0, Math.floor(totalXp || 0));
  let level = 1;
  while (level < MAX_LEVEL && xp >= levelStartXp(level + 1)) level++;
  const rank = rankFor(level);
  if (level === MAX_LEVEL) return { level, intoLevel: xp - levelStartXp(level), levelSize: 0, toNext: 0, progress: 1, rank };
  const size = xpForNextLevel(level);
  const into = xp - levelStartXp(level);
  return { level, intoLevel: into, levelSize: size, toNext: size - into, progress: into / size, rank };
}

/** Levels gained between two XP totals (for the "level up!" moment after a game). */
export function levelsGained(xpBefore: number, xpAfter: number): number {
  return Math.max(0, levelFor(xpAfter).level - levelFor(xpBefore).level);
}
