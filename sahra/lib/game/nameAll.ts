import { normalizeAnswer } from "./normalize";

/**
 * "Name them all" (سمّيهم كلهم): pure logic for the solo timed lists.
 * A list ("the governorates of Jordan") and a timer. The player types names; each one that
 * matches an item they haven't found yet scores FIND_POINTS, and finding every item adds
 * ALL_BONUS. Wrong guesses cost nothing. Matching is loose (normalizeAnswer) and each item
 * may have aliases ("عمان" / "العاصمة عمّان").
 */

export const FIND_POINTS = 100;
export const ALL_BONUS = 500;
/** Network grace after the timer ends, like solo trivia. */
export const GRACE_MS = 1500;
export const MAX_GUESS_LENGTH = 40;

export type NameAllItem = { name: string; aliases: string[] };
export type NameAllList = { id: string; title: string; items: NameAllItem[]; seconds: number };

export type Match = { kind: "found"; index: number } | { kind: "already"; index: number } | { kind: "miss" };

/** Finds the item a guess names (by its name or an alias). */
export function matchItem(items: readonly NameAllItem[], found: readonly number[], text: string): Match {
  const key = normalizeAnswer(text);
  if (!key) return { kind: "miss" };
  const index = items.findIndex((it) => [it.name, ...it.aliases].some((n) => normalizeAnswer(n) === key));
  if (index < 0) return { kind: "miss" };
  return found.includes(index) ? { kind: "already", index } : { kind: "found", index };
}

export function nameAllPoints(found: number, total: number): number {
  return found * FIND_POINTS + (total > 0 && found >= total ? ALL_BONUS : 0);
}
export const maxNameAllPoints = (total: number) => nameAllPoints(total, total);

export type NameAllState = {
  v: 1;
  kind: "name_all";
  phase: "playing" | "finished";
  listId: string;
  startedAt: number;
  seconds: number;
  total: number;
  /** Item indexes found, in the order they were found. */
  found: number[];
  guesses: number;
};

export function createNameAllState(list: NameAllList, now: number): NameAllState {
  return { v: 1, kind: "name_all", phase: "playing", listId: list.id, startedAt: now, seconds: list.seconds, total: list.items.length, found: [], guesses: 0 };
}

/** Over once the timer (plus the grace) has run out, or every item is found. */
export function isOver(s: NameAllState, now: number): boolean {
  return s.found.length >= s.total || now > s.startedAt + s.seconds * 1000 + GRACE_MS;
}

/** Applies a guess. Returns the new state and what happened (late guesses are ignored). */
export function guess(s: NameAllState, items: readonly NameAllItem[], text: string, now: number): { state: NameAllState; match: Match | "late" } {
  if (s.phase !== "playing" || isOver(s, now)) return { state: s, match: "late" };
  const match = matchItem(items, s.found, text.slice(0, MAX_GUESS_LENGTH));
  const state = { ...s, guesses: s.guesses + 1, found: match.kind === "found" ? [...s.found, match.index] : s.found };
  return { state, match };
}
