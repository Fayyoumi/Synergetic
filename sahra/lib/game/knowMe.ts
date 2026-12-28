import { shuffle, type Rng } from "./round";
import { xpFor } from "./scoring";

/**
 * "Do you know me?" (بتعرفني؟): pure logic.
 *   lobby → answer_open → reveal → answer_open → … → final → lobby
 *
 * Each round one player is in the hot seat with a question about themselves (2–4 choices).
 * They answer secretly on their phone while everyone else guesses what they picked, all
 * within ANSWER_SECONDS. At the reveal: every right guess scores +100, and the hot-seat
 * player gets +50 for each person who knew them. If the hot seat doesn't answer in time,
 * the round scores nothing. Everyone takes the hot seat once (up to MAX_ROUNDS).
 */

export const ANSWER_SECONDS = 20;
export const MIN_PLAYERS = 3;
export const MAX_ROUNDS = 8;
export const GUESS_POINTS = 100;
export const KNOWN_POINTS = 50;

export type KnowMeQuestion = { id: string; text: string; options: string[] };
export type KnowMeRound = { hotSeat: string; question: KnowMeQuestion };

export type KnowMeResult = {
  index: number;
  hotSeat: string;
  /** The hot seat's answer, or null if they didn't answer in time (no points). */
  answer: number | null;
  /** Each guesser's pick. */
  guesses: Record<string, number>;
  /** Guessers who got it right. */
  correct: string[];
  hotPoints: number;
};

export type KnowMeState = {
  v: 1;
  kind: "know_me";
  phase: "lobby" | "answer_open" | "reveal" | "final";
  gameId: string | null;
  players: string[];
  rounds: KnowMeRound[];
  index: number;
  startedAt: number;
  gameStartedAt: number;
  scores: Record<string, number>;
  lastResult: KnowMeResult | null;
  /** Rounds where everyone knew the hot seat ("كلكم بتعرفوه!"), for the final. */
  results: KnowMeResult[];
};

export type KnowMeAction =
  | { type: "start"; gameId: string; players: string[]; questions: KnowMeQuestion[]; rng: Rng; now: number }
  | { type: "reveal"; index: number; picks: Record<string, number>; now: number; force: boolean }
  | { type: "advance"; now: number; joined?: string[] }
  | { type: "remove"; seatId: string }
  | { type: "lobby" };

export type KnowMeError = "wrong_phase" | "stale_round" | "too_early" | "need_players" | "no_questions";
export type KnowMeReducerResult = { ok: true; state: KnowMeState } | { ok: false; error: KnowMeError };

const fail = (error: KnowMeError): KnowMeReducerResult => ({ ok: false, error });

export function createKnowMeState(): KnowMeState {
  return { v: 1, kind: "know_me", phase: "lobby", gameId: null, players: [], rounds: [], index: 0, startedAt: 0, gameStartedAt: 0, scores: {}, lastResult: null, results: [] };
}

export const currentRound = (s: Pick<KnowMeState, "rounds" | "index">): KnowMeRound | null => s.rounds[s.index] ?? null;

/** A pick is valid when the player is in the game and the choice exists for this question. */
export function validPick(s: KnowMeState, seat: string, choice: number): boolean {
  const round = currentRound(s);
  return s.phase === "answer_open" && !!round && s.players.includes(seat) && Number.isInteger(choice) && choice >= 0 && choice < round.question.options.length;
}

export function answerTimeUp(s: Pick<KnowMeState, "startedAt">, now: number): boolean {
  return now - s.startedAt >= ANSWER_SECONDS * 1000;
}

/** Everyone in the game has picked (the hot seat answered, everyone else guessed). */
export function everyonePicked(s: KnowMeState, picks: Readonly<Record<string, number>>): boolean {
  return s.players.every((p) => p in picks);
}

/** One round per player (in random order), up to MAX_ROUNDS and the number of questions. */
export function buildKnowMeRounds(players: string[], questions: KnowMeQuestion[], rng: Rng): KnowMeRound[] {
  const seats = shuffle(players, rng);
  const qs = shuffle(questions, rng);
  const n = Math.min(seats.length, qs.length, MAX_ROUNDS);
  return Array.from({ length: n }, (_, i) => ({ hotSeat: seats[i], question: qs[i] }));
}

/** Scores one round from the picks (the hot seat's pick is the answer). */
export function scoreRound(index: number, round: KnowMeRound, players: readonly string[], picks: Readonly<Record<string, number>>): KnowMeResult {
  const answer = round.hotSeat in picks && players.includes(round.hotSeat) ? picks[round.hotSeat] : null;
  const guesses = Object.fromEntries(Object.entries(picks).filter(([seat]) => seat !== round.hotSeat && players.includes(seat)));
  const correct = answer === null ? [] : Object.keys(guesses).filter((seat) => guesses[seat] === answer);
  return { index, hotSeat: round.hotSeat, answer, guesses, correct, hotPoints: correct.length * KNOWN_POINTS };
}

export function knowMeReducer(s: KnowMeState, a: KnowMeAction): KnowMeReducerResult {
  switch (a.type) {
    case "start": {
      if (s.phase !== "lobby") return fail("wrong_phase");
      const players = [...new Set(a.players)];
      if (players.length < MIN_PLAYERS) return fail("need_players");
      const rounds = buildKnowMeRounds(players, a.questions, a.rng);
      if (rounds.length === 0) return fail("no_questions");
      return {
        ok: true,
        state: {
          ...createKnowMeState(),
          phase: "answer_open",
          gameId: a.gameId,
          players,
          rounds,
          startedAt: a.now,
          gameStartedAt: a.now,
          scores: Object.fromEntries(players.map((p) => [p, 0])),
        },
      };
    }
    case "reveal": {
      if (s.phase !== "answer_open") return fail("wrong_phase");
      if (a.index !== s.index) return fail("stale_round");
      if (!everyonePicked(s, a.picks) && !(a.force && answerTimeUp(s, a.now))) return fail("too_early");
      const result = scoreRound(s.index, s.rounds[s.index], s.players, a.picks);
      const scores = { ...s.scores };
      for (const seat of result.correct) scores[seat] = (scores[seat] ?? 0) + GUESS_POINTS;
      if (result.hotPoints > 0) scores[result.hotSeat] = (scores[result.hotSeat] ?? 0) + result.hotPoints;
      return { ok: true, state: { ...s, phase: "reveal", scores, lastResult: result, results: [...s.results, result] } };
    }
    case "advance": {
      if (s.phase !== "reveal") return fail("wrong_phase");
      const players = [...s.players, ...(a.joined ?? []).filter((j) => !s.players.includes(j))];
      const scores = { ...s.scores };
      for (const p of players) scores[p] ??= 0;
      // Skip rounds whose hot seat has left.
      let next = s.index + 1;
      while (next < s.rounds.length && !players.includes(s.rounds[next].hotSeat)) next++;
      if (next >= s.rounds.length) return { ok: true, state: { ...s, players, scores, phase: "final" } };
      return { ok: true, state: { ...s, players, scores, index: next, phase: "answer_open", startedAt: a.now } };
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
      return { ok: true, state: createKnowMeState() };
  }
}

export type KnowMeStanding = { seatId: string; points: number; xp: number; rank: number };
/** Final standings: most points first (ties share a rank). */
export function knowMeFinal(s: KnowMeState): KnowMeStanding[] {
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
