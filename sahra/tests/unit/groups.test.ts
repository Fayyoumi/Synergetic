import { describe, expect, it } from "vitest";
import { checkGathering, checkJoin, cleanGroupName, GROUP_NAME_MAX, MAX_GROUPS, MAX_MEMBERS, nextGathering } from "@/lib/game/groups";

const now = new Date("2026-12-29T12:00:00Z");

describe("groups", () => {
  it("cleans names", () => {
    expect(cleanGroupName("  شلة   الجامعة ")).toBe("شلة الجامعة");
    expect(cleanGroupName("   ")).toBeNull();
    expect(cleanGroupName("x".repeat(GROUP_NAME_MAX))).toHaveLength(GROUP_NAME_MAX);
    expect(cleanGroupName("x".repeat(GROUP_NAME_MAX + 1))).toBeNull();
  });

  it("checks the gathering time", () => {
    expect(checkGathering(new Date("2026-12-29T11:00:00Z"), now)).toBe("past");
    expect(checkGathering(new Date("invalid"), now)).toBe("past");
    expect(checkGathering(new Date("2027-01-02T18:00:00Z"), now)).toBe("ok");
    expect(checkGathering(new Date("2027-03-15T18:00:00Z"), now)).toBe("too_far");
  });

  it("finds the soonest gathering still ahead", () => {
    const groups = [
      { id: "a", nextGatheringAt: "2027-01-05T18:00:00Z" },
      { id: "b", nextGatheringAt: null },
      { id: "c", nextGatheringAt: "2027-01-02T18:00:00Z" },
      { id: "d", nextGatheringAt: "2026-12-29T08:00:00Z" }, // started 4 h ago: still on tonight
      { id: "e", nextGatheringAt: "2026-12-28T18:00:00Z" }, // over
    ];
    expect(nextGathering(groups, now)?.id).toBe("d");
    expect(nextGathering(groups.filter((g) => g.id !== "d"), now)?.id).toBe("c");
    expect(nextGathering([{ nextGatheringAt: null }], now)).toBeNull();
  });

  it("checks joining", () => {
    expect(checkJoin({ isMember: true, members: 3, myGroups: 1 })).toBe("member");
    expect(checkJoin({ isMember: false, members: MAX_MEMBERS, myGroups: 1 })).toBe("full");
    expect(checkJoin({ isMember: false, members: 3, myGroups: MAX_GROUPS })).toBe("too_many");
    expect(checkJoin({ isMember: false, members: 3, myGroups: 0 })).toBe("ok");
  });
});

describe("gathering times are Amman time", () => {
  it("reads and writes the input as Amman wall-clock time", async () => {
    const { ammanLocalToIso, isoToAmmanLocal } = await import("@/lib/game/groups");
    expect(ammanLocalToIso("2027-01-01T20:00")).toBe("2027-01-01T17:00:00.000Z");
    expect(isoToAmmanLocal("2027-01-01T17:00:00.000Z")).toBe("2027-01-01T20:00");
    expect(isoToAmmanLocal(ammanLocalToIso("2027-06-15T09:30")!)).toBe("2027-06-15T09:30");
    expect(ammanLocalToIso("bad")).toBeNull();
  });
});
