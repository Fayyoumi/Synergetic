import { describe, expect, it } from "vitest";
import { levelFor, levelStartXp, levelsGained, MAX_LEVEL, rankFor, xpForNextLevel } from "@/lib/game/levels";

describe("levels", () => {
  it("starts at level 1 with 0 XP", () => {
    expect(levelFor(0)).toMatchObject({ level: 1, intoLevel: 0, levelSize: 100, toNext: 100, progress: 0, rank: "newcomer" });
  });

  it("follows the curve: 100, then +50 per level", () => {
    expect([1, 2, 3, 4, 5].map(xpForNextLevel)).toEqual([100, 150, 200, 250, 300]);
    expect([1, 2, 3, 4, 5, 10].map(levelStartXp)).toEqual([0, 100, 250, 450, 700, 2700]);
  });

  it("changes level exactly at the threshold", () => {
    expect(levelFor(99).level).toBe(1);
    expect(levelFor(100).level).toBe(2);
    expect(levelFor(249).level).toBe(2);
    expect(levelFor(250)).toMatchObject({ level: 3, intoLevel: 0, toNext: 200 });
    expect(levelFor(350).progress).toBeCloseTo(0.5);
  });

  it("caps at the max level", () => {
    const top = levelFor(10_000_000);
    expect(top).toMatchObject({ level: MAX_LEVEL, toNext: 0, progress: 1, rank: "king" });
  });

  it("treats bad input as 0", () => {
    expect(levelFor(-5).level).toBe(1);
    expect(levelFor(Number.NaN).level).toBe(1);
  });

  it("names rank bands", () => {
    expect([1, 4, 5, 9, 10, 19, 20, 34, 35, 49, 50].map(rankFor)).toEqual([
      "newcomer", "newcomer", "regular", "regular", "star", "star", "expert", "expert", "legend", "legend", "king",
    ]);
  });

  it("counts levels gained by a game", () => {
    expect(levelsGained(90, 95)).toBe(0);
    expect(levelsGained(90, 110)).toBe(1);
    expect(levelsGained(0, 460)).toBe(3);
    expect(levelsGained(500, 100)).toBe(0);
  });
});
