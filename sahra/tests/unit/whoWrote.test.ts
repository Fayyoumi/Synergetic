import { describe, expect, it } from "vitest";
import { seededRng } from "@/lib/game/round";
import {
  FOOL_POINTS,
  MAX_CARDS,
  RIGHT_POINTS,
  buildCards,
  checkEntry,
  createWhoWroteState,
  currentCard,
  pokerFace,
  validGuess,
  whoWroteFinal,
  whoWroteReducer,
  type WhoWroteState,
} from "@/lib/game/whoWrote";

const rng = () => seededRng(7);
const prompts = [
  { id: "p1", text: "شو أغرب أكلة بتحبها؟" },
  { id: "p2", text: "شو أغرب هدية أخذتها؟" },
  { id: "p3", text: "ثالث" },
];
function ok(r: ReturnType<typeof whoWroteReducer>): WhoWroteState {
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
const started = () => ok(whoWroteReducer(createWhoWroteState(), { type: "start", gameId: "g", players: ["A", "B", "C"], prompts, rng: rng(), now: 0 }));

describe("who wrote it", () => {
  it("needs 3 players and a prompt; plays 2 prompts", () => {
    expect(whoWroteReducer(createWhoWroteState(), { type: "start", gameId: "g", players: ["A", "B"], prompts, rng: rng(), now: 0 })).toEqual({ ok: false, error: "need_players" });
    expect(whoWroteReducer(createWhoWroteState(), { type: "start", gameId: "g", players: ["A", "B", "C"], prompts: [], rng: rng(), now: 0 })).toEqual({ ok: false, error: "no_questions" });
    const s = started();
    expect(s.phase).toBe("write_open");
    expect(s.prompts).toHaveLength(2);
    expect(s.stage).toBe(1);
  });

  it("checks entries", () => {
    const s = started();
    expect(checkEntry(s, "A", "  ")).toBe("empty");
    expect(checkEntry(s, "A", "x".repeat(81))).toBe("too_long");
    expect(checkEntry(s, "Z", "hi")).toBe("not_player");
    expect(checkEntry(s, "A", "منسف بالكاتشب")).toBe("ok");
  });

  it("cards: only players who wrote, shuffled, capped", () => {
    const players = Array.from({ length: 9 }, (_, i) => `P${i}`);
    const entries = Object.fromEntries(players.map((p) => [p, `answer ${p}`]));
    delete entries.P3;
    const cards = buildCards(players, entries, rng());
    expect(cards).toHaveLength(MAX_CARDS);
    expect(cards.every((c) => c.text === `answer ${c.author}` && c.author !== "P3")).toBe(true);
  });

  it("waits for everyone (or the timer), then scores: +100 right, +50 to the author per wrong guess", () => {
    let s = started();
    const entries = { A: "a", B: "b", C: "c" };
    expect(whoWroteReducer(s, { type: "close_write", stage: 1, entries: { A: "a" }, rng: rng(), now: 1000, force: true })).toEqual({ ok: false, error: "too_early" });
    s = ok(whoWroteReducer(s, { type: "close_write", stage: 1, entries, rng: rng(), now: 1000, force: false }));
    expect(s.phase).toBe("guess_open");
    expect(s.stage).toBe(2);
    expect(s.cards).toHaveLength(3);
    const card = currentCard(s)!;
    const others = ["A", "B", "C"].filter((p) => p !== card.author);
    // The author keeps (own seat); a guesser can't name themselves.
    expect(validGuess(s, card.author, card.author)).toBe(true);
    expect(validGuess(s, card.author, others[0])).toBe(false);
    expect(validGuess(s, others[0], others[0])).toBe(false);
    expect(validGuess(s, others[0], card.author)).toBe(true);
    const guesses = { [card.author]: card.author, [others[0]]: card.author, [others[1]]: others[0] };
    expect(whoWroteReducer(s, { type: "close_guess", stage: 1, guesses, now: 2000, force: false })).toEqual({ ok: false, error: "stale_round" });
    s = ok(whoWroteReducer(s, { type: "close_guess", stage: 2, guesses, now: 2000, force: false }));
    expect(s.phase).toBe("reveal");
    expect(s.lastResult).toMatchObject({ author: card.author, correct: [others[0]], fooled: 1 });
    expect(s.scores[others[0]]).toBe(RIGHT_POINTS);
    expect(s.scores[card.author]).toBe(FOOL_POINTS);
    expect(s.scores[others[1]]).toBe(0);
  });

  it("goes through every card, then the next prompt, then the end", () => {
    let s = started();
    for (let set = 0; set < 2; set++) {
      s = ok(whoWroteReducer(s, { type: "close_write", stage: s.stage, entries: { A: "a", B: "b", C: "c" }, rng: rng(), now: 0, force: false }));
      for (let c = 0; c < 3; c++) {
        expect(s.phase).toBe("guess_open");
        s = ok(whoWroteReducer(s, { type: "close_guess", stage: s.stage, guesses: {}, now: 999_999, force: true }));
        s = ok(whoWroteReducer(s, { type: "advance", now: 0 }));
      }
      expect(s.phase).toBe(set === 0 ? "write_open" : "final");
    }
    expect(s.results).toHaveLength(6);
    expect(whoWroteFinal(s).every((x) => x.points === 0 && x.rank === 1)).toBe(true);
  });

  it("veto: only the author; before the reveal it cancels the card, after it hides it (points stand)", () => {
    let s = ok(whoWroteReducer(started(), { type: "close_write", stage: 1, entries: { A: "a", B: "b", C: "c" }, rng: rng(), now: 0, force: false }));
    const card = currentCard(s)!;
    const other = ["A", "B", "C"].find((p) => p !== card.author)!;
    expect(whoWroteReducer(s, { type: "veto", seatId: other, now: 0 })).toEqual({ ok: false, error: "not_author" });
    const cancelled = ok(whoWroteReducer(s, { type: "veto", seatId: card.author, now: 0 }));
    expect(cancelled.phase).toBe("reveal");
    expect(cancelled.lastResult).toMatchObject({ vetoed: "before", points: {}, correct: [] });
    expect(Object.values(cancelled.scores).every((v) => v === 0)).toBe(true);

    const third = ["A", "B", "C"].find((p) => p !== other && p !== card.author)!;
    s = ok(whoWroteReducer(s, { type: "close_guess", stage: s.stage, guesses: { [other]: third }, now: 999_999, force: true }));
    expect(s.scores[card.author]).toBe(FOOL_POINTS);
    const before = { ...s.scores };
    s = ok(whoWroteReducer(s, { type: "veto", seatId: card.author, now: 0 }));
    expect(s.lastResult?.vetoed).toBe("after");
    expect(s.scores).toEqual(before);
    expect(s.results.at(-1)?.vetoed).toBe("after");
  });

  it("skips the cards of players who left; poker face counts fooled guessers", () => {
    let s = ok(whoWroteReducer(started(), { type: "close_write", stage: 1, entries: { A: "a", B: "b", C: "c" }, rng: rng(), now: 0, force: false }));
    s = ok(whoWroteReducer(s, { type: "close_guess", stage: s.stage, guesses: {}, now: 999_999, force: true }));
    const nextAuthor = s.cards[1].author;
    s = ok(whoWroteReducer(s, { type: "remove", seatId: nextAuthor }));
    s = ok(whoWroteReducer(s, { type: "advance", now: 0 }));
    expect(currentCard(s)?.author).toBe(s.cards[2].author);
    expect(s.card).toBe(2);
    expect(pokerFace({ players: ["A", "B"], results: [{ author: "A", fooled: 2, vetoed: null }, { author: "B", fooled: 3, vetoed: "before" }] as never })).toEqual({ seatId: "A", fooled: 2 });
    expect(pokerFace({ players: ["A"], results: [] })).toBeNull();
  });
});
