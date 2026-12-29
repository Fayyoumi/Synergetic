import { shuffle, type Rng } from "./round";

/**
 * Map quiz (وين على الخريطة؟): pure logic. Solo.
 *   question → reveal → question → … → finished
 *
 * Kassa names a region ("وين إربد؟") and the player taps it on a flat map within
 * QUESTION_SECONDS. A right tap scores 100 + 10 per whole second left; a wrong tap or
 * a timeout scores 0. All right: +ALL_BONUS. The server times every answer by arrival.
 * Regions reach the phone in a shuffled order as plain shapes (no ids, no names), so the
 * page source doesn't give the answers away.
 */

export const QUESTION_SECONDS = 10;
export const ROUNDS = 10;
export const RIGHT_POINTS = 100;
export const SECOND_POINTS = 10;
export const ALL_BONUS = 300;
export const GRACE_MS = 1500;

export type MapRegion = { id: string; name: string; name_en: string; path: string; cx: number; cy: number; small: boolean; tx?: number; ty?: number };
export type MapSet = { id: string; title: string; width: number; height: number; tap_r?: number; regions: MapRegion[] };

export type MapAnswer = { target: number; picked: number | null; correct: boolean; points: number };
export type MapQuizState = {
  v: 1;
  kind: "map_quiz";
  mapId: string;
  phase: "question" | "reveal" | "finished";
  /** Region ids in the order the phone draws them (its "keys" are indexes into this). */
  keys: string[];
  /** The questions: indexes into `keys`. */
  order: number[];
  index: number;
  startedAt: number;
  answers: MapAnswer[];
};

export function createMapQuizState(map: MapSet, rng: Rng, now: number): MapQuizState {
  const keys = shuffle(map.regions.map((r) => r.id), rng);
  const order = shuffle(keys.map((_, i) => i), rng).slice(0, Math.min(ROUNDS, keys.length));
  return { v: 1, kind: "map_quiz", mapId: map.id, phase: "question", keys, order, index: 0, startedAt: now, answers: [] };
}

/** Whole seconds left (0 = timeout), as the phone's countdown shows them. */
export function secondsLeft(s: Pick<MapQuizState, "startedAt">, now: number): number {
  return Math.max(0, Math.min(QUESTION_SECONDS, Math.ceil((QUESTION_SECONDS * 1000 - (now - s.startedAt)) / 1000)));
}

export const pointsFor = (correct: boolean, left: number) => (correct ? RIGHT_POINTS + SECOND_POINTS * left : 0);

export type AnswerResult = { ok: true; state: MapQuizState; answer: MapAnswer } | { ok: false; error: "wrong_phase" | "stale" | "bad_pick" };

/** The player tapped region `picked` (an index into keys), or null when the timer ran out. */
export function answer(s: MapQuizState, index: number, picked: number | null, now: number): AnswerResult {
  if (s.phase !== "question") return { ok: false, error: "wrong_phase" };
  if (index !== s.index) return { ok: false, error: "stale" };
  if (picked !== null && (!Number.isInteger(picked) || picked < 0 || picked >= s.keys.length)) return { ok: false, error: "bad_pick" };
  const late = now - s.startedAt > QUESTION_SECONDS * 1000 + GRACE_MS;
  const target = s.order[s.index];
  const pick = late ? null : picked;
  const correct = pick === target;
  // The grace covers network delay, never extra points: a late-but-in-grace tap scores as 0 s left.
  const a: MapAnswer = { target, picked: pick, correct, points: pointsFor(correct, secondsLeft(s, now)) };
  return { ok: true, state: { ...s, phase: "reveal", answers: [...s.answers, a] }, answer: a };
}

export function next(s: MapQuizState, now: number): MapQuizState | null {
  if (s.phase !== "reveal") return null;
  if (s.index + 1 >= s.order.length) return { ...s, phase: "finished" };
  return { ...s, phase: "question", index: s.index + 1, startedAt: now };
}

export function mapQuizPoints(s: Pick<MapQuizState, "answers" | "order">): { points: number; correct: number; allRight: boolean } {
  const correct = s.answers.filter((a) => a.correct).length;
  const allRight = s.answers.length === s.order.length && correct === s.order.length;
  return { points: s.answers.reduce((n, a) => n + a.points, 0) + (allRight ? ALL_BONUS : 0), correct, allRight };
}

export const maxMapQuizPoints = (rounds: number) => rounds * (RIGHT_POINTS + SECOND_POINTS * QUESTION_SECONDS) + ALL_BONUS;
