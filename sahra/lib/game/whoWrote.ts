import { shuffle, type Rng } from "./round";
import { xpFor } from "./scoring";

/**
 * "Who wrote it?" (مين كتبها؟): pure logic.
 *   lobby → write_open → guess_open → reveal → guess_open → … → write_open (next prompt) → … → final → lobby
 *
 * Each set has one approved prompt ("شو أغرب أكلة بتحبها؟"). In WRITE_SECONDS everyone
 * secretly writes an answer. Then the answers come up one at a time as cards, with no name,
 * and in GUESS_SECONDS everyone guesses who wrote it. The author taps "keep" on their own
 * phone (so the TV's "who's done" list never gives them away) or skips the card.
 * A right guess scores +100; the author gets +50 for each player who guessed wrong.
 *
 * An author can always skip their own card: during the guessing it's cancelled (no points,
 * nobody's name shown); after the reveal it's hidden from the screen (points stand).
 * Every timed phase has its own `stage` number, so late or replayed requests are ignored.
 */

export const WRITE_SECONDS = 60;
export const GUESS_SECONDS = 20;
export const MIN_PLAYERS = 3;
export const SETS = 2;
/** At most this many answers come up per prompt (picked at random when more were written). */
export const MAX_CARDS = 6;
export const RIGHT_POINTS = 100;
export const FOOL_POINTS = 50;
export const MAX_ANSWER_LENGTH = 80;

export type WhoWrotePrompt = { id: string; text: string };
export type WhoWroteCard = { author: string; text: string };

export type WhoWroteResult = {
  stage: number;
  set: number;
  card: number;
  author: string;
  text: string;
  /** Guesser → the player they named (the author's own "keep" isn't a guess). */
  guesses: Record<string, string>;
  correct: string[];
  fooled: number;
  points: Record<string, number>;
  /** The author skipped it: before the reveal (no points) or after (hidden, points stand). */
  vetoed: "before" | "after" | null;
};

export type WhoWroteState = {
  v: 1;
  kind: "who_wrote";
  phase: "lobby" | "write_open" | "guess_open" | "reveal" | "final";
  gameId: string | null;
  players: string[];
  prompts: WhoWrotePrompt[];
  set: number;
  /** The current set's cards (from guess_open on). */
  cards: WhoWroteCard[];
  card: number;
  /** Increments every time a timed phase opens. */
  stage: number;
  startedAt: number;
  gameStartedAt: number;
  scores: Record<string, number>;
  lastResult: WhoWroteResult | null;
  results: WhoWroteResult[];
};

export type WhoWroteAction =
  | { type: "start"; gameId: string; players: string[]; prompts: WhoWrotePrompt[]; rng: Rng; now: number }
  | { type: "close_write"; stage: number; entries: Record<string, string>; rng: Rng; now: number; force: boolean }
  | { type: "close_guess"; stage: number; guesses: Record<string, string>; now: number; force: boolean }
  | { type: "veto"; seatId: string; now: number }
  | { type: "advance"; now: number; joined?: string[] }
  | { type: "remove"; seatId: string }
  | { type: "lobby" };

export type WhoWroteError = "wrong_phase" | "stale_round" | "too_early" | "need_players" | "no_questions" | "not_author";
export type WhoWroteReducerResult = { ok: true; state: WhoWroteState } | { ok: false; error: WhoWroteError };
const fail = (error: WhoWroteError): WhoWroteReducerResult => ({ ok: false, error });

export function createWhoWroteState(): WhoWroteState {
  return {
    v: 1,
    kind: "who_wrote",
    phase: "lobby",
    gameId: null,
    players: [],
    prompts: [],
    set: 0,
    cards: [],
    card: 0,
    stage: 0,
    startedAt: 0,
    gameStartedAt: 0,
    scores: {},
    lastResult: null,
    results: [],
  };
}

export const currentPrompt = (s: Pick<WhoWroteState, "prompts" | "set">): WhoWrotePrompt | null => s.prompts[s.set] ?? null;
export const currentCard = (s: Pick<WhoWroteState, "phase" | "cards" | "card">): WhoWroteCard | null =>
  s.phase === "guess_open" || s.phase === "reveal" ? (s.cards[s.card] ?? null) : null;

export type EntryCheck = "ok" | "wrong_phase" | "not_player" | "empty" | "too_long";
export function checkEntry(s: WhoWroteState, seat: string, text: string): EntryCheck {
  if (s.phase !== "write_open") return "wrong_phase";
  if (!s.players.includes(seat)) return "not_player";
  const trimmed = text.trim();
  if (!trimmed) return "empty";
  if (trimmed.length > MAX_ANSWER_LENGTH) return "too_long";
  return "ok";
}

/** A guess names any other player; the author's own entry (their own seat) means "keep". */
export function validGuess(s: WhoWroteState, seat: string, target: string): boolean {
  const card = currentCard(s);
  if (s.phase !== "guess_open" || !card || !s.players.includes(seat) || !s.players.includes(target)) return false;
  return seat === card.author ? target === seat : target !== seat;
}

export function phaseTimeUp(s: Pick<WhoWroteState, "phase" | "startedAt">, now: number): boolean {
  const secs = s.phase === "write_open" ? WRITE_SECONDS : GUESS_SECONDS;
  return now - s.startedAt >= secs * 1000;
}

export const everyoneWrote = (s: WhoWroteState, entries: Readonly<Record<string, string>>) => s.players.every((p) => p in entries);
export const everyoneGuessed = (s: WhoWroteState, guesses: Readonly<Record<string, string>>) => s.players.every((p) => p in guesses);

/** The cards of a set: the answers of players still here, shuffled, at most MAX_CARDS. */
export function buildCards(players: readonly string[], entries: Readonly<Record<string, string>>, rng: Rng): WhoWroteCard[] {
  const cards = players.filter((p) => entries[p]?.trim()).map((p) => ({ author: p, text: entries[p].trim() }));
  return shuffle(cards, rng).slice(0, MAX_CARDS);
}

export function scoreCard(s: WhoWroteState, card: WhoWroteCard, guesses: Readonly<Record<string, string>>): WhoWroteResult {
  const points: Record<string, number> = Object.fromEntries(s.players.map((p) => [p, 0]));
  const valid: Record<string, string> = {};
  const correct: string[] = [];
  let fooled = 0;
  for (const seat of s.players) {
    const g = guesses[seat];
    if (seat === card.author || !g || g === seat || !s.players.includes(g)) continue;
    valid[seat] = g;
    if (g === card.author) {
      correct.push(seat);
      points[seat] += RIGHT_POINTS;
    } else fooled++;
  }
  if (s.players.includes(card.author)) points[card.author] += fooled * FOOL_POINTS;
  return { stage: s.stage, set: s.set, card: s.card, author: card.author, text: card.text, guesses: valid, correct, fooled, points, vetoed: null };
}

/** The next card whose author is still playing, or the next prompt, or the end. */
function nextCard(s: WhoWroteState, from: number, now: number): WhoWroteState {
  for (let c = from; c < s.cards.length; c++) {
    if (s.players.includes(s.cards[c].author)) return { ...s, phase: "guess_open", card: c, stage: s.stage + 1, startedAt: now };
  }
  const set = s.set + 1;
  if (set >= s.prompts.length) return { ...s, phase: "final" };
  return { ...s, phase: "write_open", set, cards: [], card: 0, stage: s.stage + 1, startedAt: now };
}

export function whoWroteReducer(s: WhoWroteState, a: WhoWroteAction): WhoWroteReducerResult {
  switch (a.type) {
    case "start": {
      if (s.phase !== "lobby") return fail("wrong_phase");
      const players = [...new Set(a.players)];
      if (players.length < MIN_PLAYERS) return fail("need_players");
      const prompts = shuffle(a.prompts, a.rng).slice(0, SETS);
      if (prompts.length === 0) return fail("no_questions");
      return {
        ok: true,
        state: { ...createWhoWroteState(), phase: "write_open", gameId: a.gameId, players, prompts, stage: 1, startedAt: a.now, gameStartedAt: a.now, scores: Object.fromEntries(players.map((p) => [p, 0])) },
      };
    }
    case "close_write": {
      if (s.phase !== "write_open") return fail("wrong_phase");
      if (a.stage !== s.stage) return fail("stale_round");
      if (!everyoneWrote(s, a.entries) && !(a.force && phaseTimeUp(s, a.now))) return fail("too_early");
      const cards = buildCards(s.players, a.entries, a.rng);
      return { ok: true, state: nextCard({ ...s, cards }, 0, a.now) };
    }
    case "close_guess": {
      if (s.phase !== "guess_open") return fail("wrong_phase");
      if (a.stage !== s.stage) return fail("stale_round");
      if (!everyoneGuessed(s, a.guesses) && !(a.force && phaseTimeUp(s, a.now))) return fail("too_early");
      const result = scoreCard(s, s.cards[s.card], a.guesses);
      const scores = { ...s.scores };
      for (const [seat, p] of Object.entries(result.points)) scores[seat] = (scores[seat] ?? 0) + p;
      return { ok: true, state: { ...s, phase: "reveal", scores, lastResult: result, results: [...s.results, result] } };
    }
    case "veto": {
      const card = currentCard(s);
      if (!card) return fail("wrong_phase");
      if (card.author !== a.seatId) return fail("not_author");
      if (s.phase === "guess_open") {
        const result: WhoWroteResult = { stage: s.stage, set: s.set, card: s.card, author: card.author, text: card.text, guesses: {}, correct: [], fooled: 0, points: {}, vetoed: "before" };
        return { ok: true, state: { ...s, phase: "reveal", lastResult: result, results: [...s.results, result] } };
      }
      if (!s.lastResult || s.lastResult.vetoed) return { ok: true, state: s };
      const hidden = { ...s.lastResult, vetoed: "after" as const };
      return { ok: true, state: { ...s, lastResult: hidden, results: s.results.map((r) => (r.stage === hidden.stage ? hidden : r)) } };
    }
    case "advance": {
      if (s.phase !== "reveal") return fail("wrong_phase");
      const players = [...s.players, ...(a.joined ?? []).filter((j) => !s.players.includes(j))];
      const scores = { ...s.scores };
      for (const p of players) scores[p] ??= 0;
      return { ok: true, state: nextCard({ ...s, players, scores }, s.card + 1, a.now) };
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
      return { ok: true, state: createWhoWroteState() };
  }
}

export type WhoWroteStanding = { seatId: string; points: number; xp: number; rank: number };
export function whoWroteFinal(s: WhoWroteState): WhoWroteStanding[] {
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

/** The author who fooled the most guessers over the game (cards they hid after the reveal still count), if any. */
export function pokerFace(s: Pick<WhoWroteState, "results" | "players">): { seatId: string; fooled: number } | null {
  const total: Record<string, number> = {};
  for (const r of s.results) if (r.vetoed !== "before" && r.fooled > 0) total[r.author] = (total[r.author] ?? 0) + r.fooled;
  const best = s.players.filter((p) => (total[p] ?? 0) > 0).sort((a, b) => total[b] - total[a])[0];
  return best ? { seatId: best, fooled: total[best] } : null;
}
