import { describe, expect, it } from "vitest";
import { MAX_FREEZES, missedDays, nextDayStreak, visibleDayStreak } from "@/lib/game/dayStreak";
import { checkBuyFreeze, earnedRewards, STREAK_FREEZE } from "@/lib/game/shop";

const s = (current: number, lastPlayedOn: string | null) => ({ current, longest: current, lastPlayedOn });

describe("streak freezes", () => {
  it("covers missed days when enough freezes are held, counting them as streak days", () => {
    expect(nextDayStreak(s(5, "2026-11-14"), "2026-11-16", 1)).toEqual({ current: 7, longest: 7, lastPlayedOn: "2026-11-16", freezesUsed: 1 });
    expect(nextDayStreak(s(5, "2026-11-14"), "2026-11-17", 2)).toMatchObject({ current: 8, freezesUsed: 2 });
  });

  it("resets and keeps the freezes when the gap is too long", () => {
    expect(nextDayStreak(s(5, "2026-11-14"), "2026-11-18", 2)).toMatchObject({ current: 1, longest: 5, freezesUsed: 0 });
    expect(nextDayStreak(s(5, "2026-11-14"), "2026-11-16", 0)).toMatchObject({ current: 1, freezesUsed: 0 });
  });

  it("never uses a freeze when no day was missed, or there was no streak", () => {
    expect(nextDayStreak(s(5, "2026-11-14"), "2026-11-15", 2).freezesUsed).toBe(0);
    expect(nextDayStreak(s(5, "2026-11-14"), "2026-11-14", 2).freezesUsed).toBe(0);
    expect(nextDayStreak(s(0, null), "2026-11-14", 2)).toMatchObject({ current: 1, freezesUsed: 0 });
    expect(nextDayStreak(s(0, "2026-11-10"), "2026-11-12", 2)).toMatchObject({ current: 1, freezesUsed: 0 });
  });

  it("shows the streak as alive while freezes can still cover the gap", () => {
    const p = s(5, "2026-11-14");
    expect(visibleDayStreak(p, "2026-11-16", 1)).toBe(5);
    expect(visibleDayStreak(p, "2026-11-17", 1)).toBe(0);
    expect(missedDays(p, "2026-11-17")).toBe(2);
    expect(missedDays(p, "2026-11-15")).toBe(0);
  });

  it("keeps the streak's start date, so streak rewards are never paid twice", () => {
    const before = earnedRewards({ totalXp: 0, dailyDates: [], streak: { current: 7, lastPlayedOn: "2026-11-14" } });
    const after = nextDayStreak(s(7, "2026-11-14"), "2026-11-16", 1);
    const rewards = earnedRewards({ totalXp: 0, dailyDates: [], streak: { current: after.current, lastPlayedOn: after.lastPlayedOn } });
    expect(rewards.filter((r) => r.reason === "streak").map((r) => r.ref)).toEqual(before.filter((r) => r.reason === "streak").map((r) => r.ref));
  });

  it("checks the purchase: limit first, then balance", () => {
    expect(checkBuyFreeze(MAX_FREEZES, 9999, MAX_FREEZES)).toBe("full");
    expect(checkBuyFreeze(0, STREAK_FREEZE.price - 1, MAX_FREEZES)).toBe("poor");
    expect(checkBuyFreeze(1, STREAK_FREEZE.price, MAX_FREEZES)).toBe("ok");
  });
});
