import { describe, expect, it } from "vitest";
import { triviaStats, type StatAnswer } from "@/lib/game/triviaStats";

const many = (category: string, right: number, wrong: number, timeLeft = 10): StatAnswer[] => [
  ...Array.from({ length: right }, () => ({ correct: true, timeLeft, category })),
  ...Array.from({ length: wrong }, () => ({ correct: false, timeLeft: 0, category })),
];

describe("trivia stats", () => {
  it("has nothing to say with no answers", () => {
    expect(triviaStats([])).toEqual({ answered: 0, correct: 0, rate: null, avgTimeLeft: null, categories: [], strongest: null, weakest: null });
  });

  it("totals, accuracy, speed and per-category rates", () => {
    const s = triviaStats([...many("geo", 8, 2, 12), ...many("sport", 2, 4, 6), ...many("food", 3, 0)]);
    expect(s.answered).toBe(19);
    expect(s.correct).toBe(13);
    expect(s.rate).toBe(68);
    expect(s.avgTimeLeft).toBe(Math.round((8 * 12 + 2 * 6 + 3 * 10) / 13));
    expect(s.categories.map((c) => [c.category, c.answered, c.rate])).toEqual([
      ["geo", 10, 80],
      ["sport", 6, 33],
      ["food", 3, 100],
    ]);
    // food is perfect but has fewer than 5 answers, so it can't be the strongest.
    expect(s.strongest).toBe("geo");
    expect(s.weakest).toBe("sport");
  });

  it("names no weakest category with one ranked category or a tie", () => {
    expect(triviaStats(many("geo", 4, 1)).weakest).toBeNull();
    expect(triviaStats([...many("geo", 3, 2), ...many("sci", 3, 2)]).weakest).toBeNull();
  });
});
