import { describe, expect, it } from "vitest";
import { createNameAllState, guess, isOver, matchItem, maxNameAllPoints, nameAllPoints, GRACE_MS, type NameAllList } from "@/lib/game/nameAll";
import { normalizeAnswer } from "@/lib/game/bluff";

const list: NameAllList = {
  id: "list-0001",
  title: "محافظات",
  seconds: 60,
  items: [
    { name: "عمّان", aliases: ["العاصمة"] },
    { name: "إربد", aliases: [] },
    { name: "الزرقاء", aliases: [] },
  ],
};

describe("name them all", () => {
  it("matches names and aliases loosely", () => {
    expect(matchItem(list.items, [], "عمان")).toEqual({ kind: "found", index: 0 });
    expect(matchItem(list.items, [], " اربد ")).toEqual({ kind: "found", index: 1 });
    expect(matchItem(list.items, [], "زرقا")).toEqual({ kind: "found", index: 2 });
    expect(matchItem(list.items, [], "معان")).toEqual({ kind: "miss" });
    expect(matchItem(list.items, [], "زرقاء")).toEqual({ kind: "found", index: 2 });
    expect(matchItem(list.items, [], "العاصمه")).toEqual({ kind: "found", index: 0 });
    expect(matchItem(list.items, [0], "عمّان")).toEqual({ kind: "already", index: 0 });
    expect(matchItem(list.items, [], "")).toEqual({ kind: "miss" });
  });

  it("scores each find, plus a bonus for all of them", () => {
    expect(nameAllPoints(2, 3)).toBe(200);
    expect(nameAllPoints(3, 3)).toBe(800);
    expect(maxNameAllPoints(12)).toBe(1700);
  });

  it("plays until the timer (plus grace) runs out or everything is found", () => {
    let s = createNameAllState(list, 0);
    let r = guess(s, list.items, "إربد", 1000);
    expect(r.match).toEqual({ kind: "found", index: 1 });
    s = r.state;
    r = guess(s, list.items, "اربد", 2000);
    expect(r.match).toEqual({ kind: "already", index: 1 });
    expect(r.state.found).toEqual([1]);
    expect(r.state.guesses).toBe(2);
    expect(guess(s, list.items, "عمان", 60_000 + GRACE_MS + 1).match).toBe("late");
    s = guess(guess(s, list.items, "عمان", 3000).state, list.items, "الزرقاء", 4000).state;
    expect(isOver(s, 5000)).toBe(true);
  });

  it("shares the loose matching with True or made up?", () => {
    expect(normalizeAnswer("الإنسانُ")).toBe(normalizeAnswer("انسان"));
  });
});
