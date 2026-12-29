import { shuffle, type Rng } from "./round";
import { xpFor } from "./scoring";

/**
 * "True or made up?" (صح ولا مألّفة؟): pure logic.
 *   lobby → write_open → pick_open → reveal → write_open → … → final → lobby
 *
 * Each round shows a true fact with a blank. In WRITE_SECONDS everyone secretly writes a
 * fake answer that sounds true. Then the real answer and every fake are shuffled together
 * (identical fakes merge; Kassa's decoys fill in when there are too few) and, in
 * PICK_SECONDS, everyone picks the one they think is real (never their own). Finding the
 * truth scores +200; each player your fake fooled gives you +100.
 */

export const WRITE_SECONDS = 60;
export const PICK_SECONDS = 25;
export const MIN_PLAYERS = 3;
export const ROUNDS = 5;
export const TRUTH_POINTS = 200;
export const FOOL_POINTS = 100;
/** Kassa's decoys pad the options up to this many. */
export const MIN_OPTIONS = 3;
export const MAX_ANSWER_LENGTH = 40;

export type BluffFact = { id: string; text: string; answer: string; decoys: string[] };

export type BluffOption = {
  text: string;
  /** Players who wrote this fake (several if they wrote the same thing). */
  authors: string[];
  truth: boolean;
  /** One of Kassa's own fakes. */
  decoy: boolean;
};

export type BluffResult = {
  index: number;
  options: BluffOption[];
  picks: Record<string, number>;
  /** Players who found the truth. */
  truthPickers: string[];
  /** How many players each author fooled this round. */
  fooled: Record<string, number>;
  /** Points each player scored this round. */
  points: Record<string, number>;
};

export type BluffState = {
  v: 1;
  kind: "bluff";
  phase: "lobby" | "write_open" | "pick_open" | "reveal" | "final";
  gameId: string | null;
  players: string[];
  facts: BluffFact[];
  index: number;
  startedAt: number;
  gameStartedAt: number;
  scores: Record<string, number>;
  /** The shuffled options of the current round (from pick_open on). */
  options: BluffOption[];
  lastResult: BluffResult | null;
  results: BluffResult[];
};

export type BluffAction =
  | { type: "start"; gameId: string; players: string[]; facts: BluffFact[]; rng: Rng; now: number }
  | { type: "close_write"; index: number; entries: Record<string, string>; rng: Rng; now: number; force: boolean }
  | { type: "close_pick"; index: number; picks: Record<string, number>; now: number; force: boolean }
  | { type: "advance"; now: number; joined?: string[] }
  | { type: "remove"; seatId: string }
  | { type: "lobby" };

export type BluffError = "wrong_phase" | "stale_round" | "too_early" | "need_players" | "no_questions";
export type BluffReducerResult = { ok: true; state: BluffState } | { ok: false; error: BluffError };
const fail = (error: BluffError): BluffReducerResult => ({ ok: false, error });

export function createBluffState(): BluffState {
  return { v: 1, kind: "bluff", phase: "lobby", gameId: null, players: [], facts: [], index: 0, startedAt: 0, gameStartedAt: 0, scores: {}, options: [], lastResult: null, results: [] };
}

export const currentFact = (s: Pick<BluffState, "facts" | "index">): BluffFact | null => s.facts[s.index] ?? null;

/**
 * Compares answers loosely: case, spaces, Arabic diacritics and tatweel, alef/ya/ta-marbuta
 * forms, Arabic-Indic digits and a leading "ال" on any word don't count.
 */
export function normalizeAnswer(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[.,!?؟،:؛"'()\-]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.startsWith("ال") ? w.slice(2) : w))
    .join(" ");
}

export type EntryCheck = "ok" | "wrong_phase" | "not_player" | "empty" | "too_long" | "too_true";
/** A fake answer is valid when it's short, not empty, and isn't the real answer. */
export function checkEntry(s: BluffState, seat: string, text: string): EntryCheck {
  const fact = currentFact(s);
  if (s.phase !== "write_open" || !fact) return "wrong_phase";
  if (!s.players.includes(seat)) return "not_player";
  const trimmed = text.trim();
  if (!normalizeAnswer(trimmed)) return "empty";
  if (trimmed.length > MAX_ANSWER_LENGTH) return "too_long";
  if (normalizeAnswer(trimmed) === normalizeAnswer(fact.answer)) return "too_true";
  return "ok";
}

/** The real answer, every distinct fake and enough of Kassa's decoys, shuffled. */
export function buildOptions(fact: BluffFact, players: readonly string[], entries: Readonly<Record<string, string>>, rng: Rng): BluffOption[] {
  const truthKey = normalizeAnswer(fact.answer);
  const byKey = new Map<string, BluffOption>([[truthKey, { text: fact.answer, authors: [], truth: true, decoy: false }]]);
  for (const seat of players) {
    const text = entries[seat]?.trim();
    if (!text) continue;
    const key = normalizeAnswer(text);
    if (!key || key === truthKey) continue;
    const existing = byKey.get(key);
    if (existing) existing.authors.push(seat);
    else byKey.set(key, { text, authors: [seat], truth: false, decoy: false });
  }
  for (const d of fact.decoys) {
    if (byKey.size >= MIN_OPTIONS) break;
    const key = normalizeAnswer(d);
    if (!byKey.has(key)) byKey.set(key, { text: d, authors: [], truth: false, decoy: true });
  }
  return shuffle([...byKey.values()], rng);
}

/** Options a player may pick: anything but their own fake. */
export function pickableBy(options: readonly BluffOption[], seat: string): number[] {
  return options.map((o, i) => (o.authors.includes(seat) ? -1 : i)).filter((i) => i >= 0);
}

export function validPick(s: BluffState, seat: string, choice: number): boolean {
  return s.phase === "pick_open" && s.players.includes(seat) && Number.isInteger(choice) && pickableBy(s.options, seat).includes(choice);
}

export function phaseTimeUp(s: Pick<BluffState, "phase" | "startedAt">, now: number): boolean {
  const secs = s.phase === "write_open" ? WRITE_SECONDS : PICK_SECONDS;
  return now - s.startedAt >= secs * 1000;
}

export const everyoneWrote = (s: BluffState, entries: Readonly<Record<string, string>>) => s.players.every((p) => p in entries);
export const everyonePicked = (s: BluffState, picks: Readonly<Record<string, number>>) => s.players.every((p) => p in picks);

/** Scores one round from the picks. */
export function scoreBluffRound(index: number, options: BluffOption[], players: readonly string[], picks: Readonly<Record<string, number>>): BluffResult {
  const points: Record<string, number> = Object.fromEntries(players.map((p) => [p, 0]));
  const fooled: Record<string, number> = {};
  const truthPickers: string[] = [];
  const valid: Record<string, number> = {};
  for (const seat of players) {
    const i = picks[seat];
    const opt = i === undefined ? undefined : options[i];
    if (!opt || opt.authors.includes(seat)) continue;
    valid[seat] = i;
    if (opt.truth) {
      truthPickers.push(seat);
      points[seat] += TRUTH_POINTS;
    } else {
      for (const author of opt.authors) {
        if (!players.includes(author)) continue;
        fooled[author] = (fooled[author] ?? 0) + 1;
        points[author] += FOOL_POINTS;
      }
    }
  }
  return { index, options, picks: valid, truthPickers, fooled, points };
}

export function bluffReducer(s: BluffState, a: BluffAction): BluffReducerResult {
  switch (a.type) {
    case "start": {
      if (s.phase !== "lobby") return fail("wrong_phase");
      const players = [...new Set(a.players)];
      if (players.length < MIN_PLAYERS) return fail("need_players");
      const facts = shuffle(a.facts, a.rng).slice(0, ROUNDS);
      if (facts.length === 0) return fail("no_questions");
      return {
        ok: true,
        state: { ...createBluffState(), phase: "write_open", gameId: a.gameId, players, facts, startedAt: a.now, gameStartedAt: a.now, scores: Object.fromEntries(players.map((p) => [p, 0])) },
      };
    }
    case "close_write": {
      if (s.phase !== "write_open") return fail("wrong_phase");
      if (a.index !== s.index) return fail("stale_round");
      if (!everyoneWrote(s, a.entries) && !(a.force && phaseTimeUp(s, a.now))) return fail("too_early");
      const options = buildOptions(s.facts[s.index], s.players, a.entries, a.rng);
      return { ok: true, state: { ...s, phase: "pick_open", options, startedAt: a.now } };
    }
    case "close_pick": {
      if (s.phase !== "pick_open") return fail("wrong_phase");
      if (a.index !== s.index) return fail("stale_round");
      if (!everyonePicked(s, a.picks) && !(a.force && phaseTimeUp(s, a.now))) return fail("too_early");
      const result = scoreBluffRound(s.index, s.options, s.players, a.picks);
      const scores = { ...s.scores };
      for (const [seat, p] of Object.entries(result.points)) scores[seat] = (scores[seat] ?? 0) + p;
      return { ok: true, state: { ...s, phase: "reveal", scores, lastResult: result, results: [...s.results, result] } };
    }
    case "advance": {
      if (s.phase !== "reveal") return fail("wrong_phase");
      const players = [...s.players, ...(a.joined ?? []).filter((j) => !s.players.includes(j))];
      const scores = { ...s.scores };
      for (const p of players) scores[p] ??= 0;
      const next = s.index + 1;
      if (next >= s.facts.length) return { ok: true, state: { ...s, players, scores, phase: "final" } };
      return { ok: true, state: { ...s, players, scores, index: next, options: [], phase: "write_open", startedAt: a.now } };
    }
    case "remove": {
      if (!s.players.includes(a.seatId)) return { ok: true, state: s };
      const players = s.players.filter((p) => p !== a.seatId);
      const { [a.seatId]: _gone, ...scores } = s.scores;
      void _gone;
      if (s.phase !== "lobby" && s.phase !== "final" && players.length < 2) return { ok: true, state: { ...s, players, scores, phase: "final" } };
      return { ok: true, state: { ...s, players, scores } };
    }
    case "lobby":
      if (s.phase !== "final") return fail("wrong_phase");
      return { ok: true, state: createBluffState() };
  }
}

export type BluffStanding = { seatId: string; points: number; xp: number; rank: number };
export function bluffFinal(s: BluffState): BluffStanding[] {
  const sorted = [...s.players].sort((a, b) => (s.scores[b] ?? 0) - (s.scores[a] ?? 0));
  let rank = 0;
  let prev: number | null = null;
  return sorted.map((seatId, i) => {
    const points = s.scores[seatId] ?? 0;
    if (points !== prev) rank = i + 1;
    prev = points;
    return { seatId, points, xp: xpFor(points), rank };
  });
}

/** The player who fooled the most people over the game ("أشطر واحد بالتأليف"), if anyone fooled anyone. */
export function bestLiar(s: BluffState): { seatId: string; fooled: number } | null {
  const total: Record<string, number> = {};
  for (const r of s.results) for (const [seat, n] of Object.entries(r.fooled)) total[seat] = (total[seat] ?? 0) + n;
  const best = s.players.filter((p) => (total[p] ?? 0) > 0).sort((a, b) => total[b] - total[a])[0];
  return best ? { seatId: best, fooled: total[best] } : null;
}
