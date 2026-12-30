import type { AdminType } from "./content";

/**
 * Pilot readiness (pure): for each game, the approved Arabic content it needs.
 * `min` is what the game needs to start at all (or to play a full round), from the
 * game rules; `good` is a default target for a 30-gathering pilot without many repeats
 * (the owner can change these numbers).
 */
export type ReadinessItem = { key: string; type: AdminType; min: number; good: number; optional?: boolean };

export const READINESS: readonly ReadinessItem[] = [
  { key: "trivia", type: "questions", min: 5, good: 150 },
  { key: "charades", type: "charades", min: 12, good: 60 },
  { key: "who_traits", type: "traits", min: 3, good: 16 },
  { key: "prompts", type: "prompts", min: 2, good: 8 },
  { key: "knowme", type: "knowme", min: 3, good: 16 },
  { key: "bluff", type: "bluff", min: 5, good: 15 },
  { key: "lists", type: "lists", min: 1, good: 5 },
  { key: "maps", type: "maps", min: 1, good: 2 },
  { key: "kassa", type: "kassa", min: 0, good: 20, optional: true },
];

export type ReadinessState = "ready" | "can_start" | "blocked";
export type ReadinessRow = ReadinessItem & { approved: number; drafts: number; state: ReadinessState; missing: number };

export function readinessState(approved: number, item: Pick<ReadinessItem, "min" | "good">): ReadinessState {
  if (approved >= item.good) return "ready";
  if (approved >= item.min) return "can_start";
  return "blocked";
}

/** Counts per admin type (approved and draft, Arabic) → one row per game, plus the overall verdict. */
export function readiness(counts: Partial<Record<AdminType, { approved: number; drafts: number }>>): { rows: ReadinessRow[]; blocked: number; ready: number } {
  const rows = READINESS.map((item) => {
    const c = counts[item.type] ?? { approved: 0, drafts: 0 };
    const state = readinessState(c.approved, item);
    return { ...item, approved: c.approved, drafts: c.drafts, state, missing: Math.max(0, item.good - c.approved) };
  });
  return {
    rows,
    blocked: rows.filter((r) => r.state === "blocked" && !r.optional).length,
    ready: rows.filter((r) => r.state === "ready").length,
  };
}
