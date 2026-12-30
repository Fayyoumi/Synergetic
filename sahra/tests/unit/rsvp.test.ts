import { describe, expect, it } from "vitest";
import { canRsvp, currentAnswers, tallyRsvp, type RsvpRow } from "@/lib/game/rsvp";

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
