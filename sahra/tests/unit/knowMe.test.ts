import { describe, expect, it } from "vitest";
import {
  ANSWER_SECONDS,
  GUESS_POINTS,
  KNOWN_POINTS,
  MAX_ROUNDS,
  buildKnowMeRounds,
  createKnowMeState,
  currentRound,
  knowMeFinal,
  knowMeReducer,
  validPick,
  type KnowMeAction,
  type KnowMeQuestion,
  type KnowMeState,
} from "@/lib/game/knowMe";
import { seededRng } from "@/lib/game/round";

const Q = (n: number): KnowMeQuestion[] => Array.from({ length: n }, (_, i) => ({ id: `knowme-${String(i + 1).padStart(4, "0")}`, text: `q${i}`, options: ["a", "b", "c"] }));
const run = (s: KnowMeState, a: KnowMeAction) => {
  const r = knowMeReducer(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const start = (players = ["A", "B", "C", "D"], questions = Q(10)) =>
  run(createKnowMeState(), { type: "start", gameId: "g", players, questions, rng: seededRng(3), now: 0 });

describe("do you know me?", () => {
  it("needs 3 players and some questions", () => {
    expect(knowMeReducer(createKnowMeState(), { type: "start", gameId: "g", players: ["A", "B"], questions: Q(5), rng: seededRng(1), now: 0 })).toEqual({ ok: false, error: "need_players" });
    expect(knowMeReducer(createKnowMeState(), { type: "start", gameId: "g", players: ["A", "B", "C"], questions: [], rng: seededRng(1), now: 0 })).toEqual({ ok: false, error: "no_questions" });
  });

  it("puts everyone in the hot seat once, up to 8 rounds and the questions available", () => {
    const players = ["A", "B", "C", "D", "E"];
    const rounds = buildKnowMeRounds(players, Q(10), seededRng(2));
    expect(rounds.map((r) => r.hotSeat).sort()).toEqual(players);
    expect(new Set(rounds.map((r) => r.question.id)).size).toBe(5);
    const many = Array.from({ length: 12 }, (_, i) => `p${i}`);
    expect(buildKnowMeRounds(many, Q(20), seededRng(2))).toHaveLength(MAX_ROUNDS);
    expect(buildKnowMeRounds(players, Q(3), seededRng(2))).toHaveLength(3);
  });

  it("scores right guesses +100 and the hot seat +50 per person who knew them", () => {
    let s = start();
    const hot = currentRound(s)!.hotSeat;
    const others = s.players.filter((p) => p !== hot);
    const picks = { [hot]: 1, [others[0]]: 1, [others[1]]: 1, [others[2]]: 0 };
    s = run(s, { type: "reveal", index: 0, picks, now: 1000, force: false });
    expect(s.phase).toBe("reveal");
    expect(s.lastResult).toMatchObject({ answer: 1, correct: [others[0], others[1]], hotPoints: 2 * KNOWN_POINTS });
    expect(s.scores[others[0]]).toBe(GUESS_POINTS);
    expect(s.scores[others[2]]).toBe(0);
    expect(s.scores[hot]).toBe(2 * KNOWN_POINTS);
  });

  it("waits for everyone unless the time is up; a silent hot seat scores nobody", () => {
    const s = start();
    const hot = currentRound(s)!.hotSeat;
    const guesser = s.players.find((p) => p !== hot)!;
    expect(knowMeReducer(s, { type: "reveal", index: 0, picks: { [guesser]: 0 }, now: 1000, force: true })).toEqual({ ok: false, error: "too_early" });
    const late = run(s, { type: "reveal", index: 0, picks: { [guesser]: 0 }, now: ANSWER_SECONDS * 1000, force: true });
    expect(late.lastResult).toMatchObject({ answer: null, correct: [], hotPoints: 0 });
    expect(Object.values(late.scores).every((v) => v === 0)).toBe(true);
    expect(knowMeReducer(late, { type: "reveal", index: 0, picks: {}, now: 0, force: true })).toEqual({ ok: false, error: "wrong_phase" });
  });

  it("checks picks against the question's choices", () => {
    const s = start();
    expect(validPick(s, "A", 0)).toBe(true);
    expect(validPick(s, "A", 3)).toBe(false);
    expect(validPick(s, "A", -1)).toBe(false);
    expect(validPick(s, "Z", 0)).toBe(false);
  });

  it("plays every round to the final, with late joiners and standings", () => {
    let s = start(["A", "B", "C"]);
    for (let i = 0; i < 3; i++) {
      const hot = currentRound(s)!.hotSeat;
      const picks = Object.fromEntries(s.players.map((p) => [p, p === hot ? 2 : p === "D" ? 1 : p === "A" || hot === "A" ? 2 : 0]));
      s = run(s, { type: "reveal", index: s.index, picks, now: 100 * i, force: false });
      s = run(s, { type: "advance", now: 100 * i + 50, joined: i === 0 ? ["D"] : [] });
      if (i === 0) expect(s.players).toContain("D");
    }
    expect(s.phase).toBe("final");
    const final = knowMeFinal(s);
    expect(final[0].seatId).toBe("A");
    expect(final.find((f) => f.seatId === "D")).toMatchObject({ points: 0, xp: 0 });
    expect(final[0].xp).toBe(Math.floor(final[0].points / 10));
    expect(run(s, { type: "lobby" }).phase).toBe("lobby");
  });

  it("skips the rounds of players who left, and ends if too few remain", () => {
    let s = start(["A", "B", "C", "D"]);
    const nextHot = s.rounds[1].hotSeat;
    s = run(s, { type: "remove", seatId: nextHot });
    s = run(s, { type: "reveal", index: 0, picks: {}, now: ANSWER_SECONDS * 1000, force: true });
    s = run(s, { type: "advance", now: 1 });
    expect(currentRound(s)!.hotSeat).not.toBe(nextHot);
    let t = start(["A", "B", "C"]);
    t = run(t, { type: "remove", seatId: "A" });
    t = run(t, { type: "remove", seatId: "B" });
    expect(t.phase).toBe("final");
  });
});
