import { describe, expect, it } from "vitest";
import { canRsvp, currentAnswers, gatheringIsTonight, stillExpected, tallyRsvp, type RsvpRow } from "@/lib/game/rsvp";

const AT = "2027-01-01T17:00:00.000Z";

describe("who's coming", () => {
  it("counts only answers for this gathering time, from current members", () => {
    const rows: RsvpRow[] = [
      { profileId: "a", answer: "going", gatheringAt: AT },
      { profileId: "b", answer: "maybe", gatheringAt: "2027-01-01T17:00:00+00:00" },
      { profileId: "c", answer: "going", gatheringAt: "2026-12-25T17:00:00.000Z" },
      { profileId: "gone", answer: "going", gatheringAt: AT },
    ];
    const answers = currentAnswers(rows, AT, ["a", "b", "c", "d"]);
    expect(answers.get("a")).toBe("going");
    expect(answers.get("b")).toBe("maybe");
    expect(answers.get("c")).toBeNull();
    expect(answers.has("gone")).toBe(false);
    expect(tallyRsvp(answers)).toEqual({ going: 1, maybe: 1, no: 0, waiting: 2 });
  });

  it("has no answers without a gathering, and closes when it starts", () => {
    expect(tallyRsvp(currentAnswers([{ profileId: "a", answer: "no", gatheringAt: AT }], null, ["a"]))).toEqual({ going: 0, maybe: 0, no: 0, waiting: 1 });
    expect(canRsvp(AT, new Date("2026-12-31T00:00:00Z"))).toBe(true);
    expect(canRsvp(AT, new Date(AT))).toBe(false);
    expect(canRsvp(null, new Date())).toBe(false);
  });
});

describe("who we're still waiting for", () => {
  it("lists members who said yes and aren't seated, and counts the maybes", () => {
    const answers = new Map<string, "going" | "maybe" | "no" | null>([
      ["a", "going"],
      ["b", "going"],
      ["c", "maybe"],
      ["d", "maybe"],
      ["e", "no"],
      ["f", null],
    ]);
    expect(stillExpected(answers, new Set(["a", "d", "e"]))).toEqual({ waiting: ["b"], arrived: 1, maybe: 1 });
  });

  it("counts a gathering as tonight from 12 hours before until 6 hours after", () => {
    const at = "2027-01-01T17:00:00.000Z";
    expect(gatheringIsTonight(at, new Date("2027-01-01T05:00:00Z"))).toBe(true);
    expect(gatheringIsTonight(at, new Date("2027-01-01T04:59:00Z"))).toBe(false);
    expect(gatheringIsTonight(at, new Date("2027-01-01T23:00:00Z"))).toBe(true);
    expect(gatheringIsTonight(at, new Date("2027-01-01T23:01:00Z"))).toBe(false);
    expect(gatheringIsTonight(null, new Date())).toBe(false);
  });
});
