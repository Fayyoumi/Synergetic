import { describe, expect, it } from "vitest";
import { tierZones, leagueAccess, leagueWeek, leagueWeekEnd, rankStandings, tierName, timeLeft, zoneOf, zoneSizes } from "@/lib/game/leagues";

describe("leagues", () => {
  it("names tiers 1..5", () => {
    expect([1, 2, 3, 4, 5].map(tierName)).toEqual(["bronze", "silver", "gold", "diamond", "legend"]);
    expect(tierName(9)).toBe("legend");
  });

  it("moves 5 up and 5 down in a full group, a third each way in small ones", () => {
    expect(zoneSizes(30)).toEqual({ up: 5, down: 5 });
    expect(zoneSizes(15)).toEqual({ up: 5, down: 5 });
    expect(zoneSizes(7)).toEqual({ up: 3, down: 2 });
    expect(zoneSizes(2)).toEqual({ up: 1, down: 0 });
    expect(zoneSizes(1)).toEqual({ up: 1, down: 0 });
    expect(zoneSizes(0)).toEqual({ up: 0, down: 0 });
  });

  it("never promotes past Legend or demotes below Bronze", () => {
    expect(zoneOf(1, 30, 3)).toBe("up");
    expect(zoneOf(5, 30, 3)).toBe("up");
    expect(zoneOf(6, 30, 3)).toBe("stay");
    expect(zoneOf(26, 30, 3)).toBe("down");
    expect(zoneOf(1, 30, 5)).toBe("stay");
    expect(zoneOf(30, 30, 1)).toBe("stay");
    expect(zoneOf(1, 1, 1)).toBe("up");
  });

  it("shows only the zones a tier has", () => {
    expect(tierZones(12, 1)).toEqual({ up: 4, down: 0 });
    expect(tierZones(12, 3)).toEqual({ up: 4, down: 4 });
    expect(tierZones(12, 5)).toEqual({ up: 0, down: 4 });
  });

  it("ranks by XP, then by who joined first", () => {
    const r = rankStandings([
      { profileId: "a", xp: 50, joinedAt: "2026-12-26T10:00:00Z" },
      { profileId: "b", xp: 80, joinedAt: "2026-12-27T10:00:00Z" },
      { profileId: "c", xp: 50, joinedAt: "2026-12-25T10:00:00Z" },
    ]);
    expect(r.map((x) => [x.profileId, x.rank])).toEqual([["b", 1], ["c", 2], ["a", 3]]);
  });

  it("weeks start on Friday in Amman", () => {
    // 2026-12-25 is a Friday.
    expect(leagueWeek(new Date("2026-12-25T00:30:00+03:00"))).toBe("2026-12-25");
    expect(leagueWeek(new Date("2026-12-31T23:59:00+03:00"))).toBe("2026-12-25"); // Thursday night
    expect(leagueWeek(new Date("2027-01-01T00:00:00+03:00"))).toBe("2027-01-01");
    // Thursday 22:00 UTC is already Friday 01:00 in Amman.
    expect(leagueWeek(new Date("2026-12-31T22:00:00Z"))).toBe("2027-01-01");
    expect(leagueWeekEnd("2026-12-25").toISOString()).toBe("2026-12-31T21:00:00.000Z");
  });

  it("leagues are for adults only", () => {
    const now = new Date("2026-12-28T12:00:00Z");
    expect(leagueAccess(null, now)).toBe("needs_birth_year");
    expect(leagueAccess(2010, now)).toBe("minor");
    expect(leagueAccess(2008, now)).toBe("minor");
    expect(leagueAccess(2007, now)).toBe("ok");
  });

  it("counts down days and hours", () => {
    expect(timeLeft(new Date("2026-12-31T21:00:00Z"), new Date("2026-12-29T16:00:00Z"))).toEqual({ days: 2, hours: 5 });
    expect(timeLeft(new Date("2026-12-31T21:00:00Z"), new Date("2027-01-02T00:00:00Z"))).toEqual({ days: 0, hours: 0 });
  });
});
