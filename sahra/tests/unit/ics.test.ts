import { describe, expect, it } from "vitest";
import { foldLine, gatheringIcs, icsText } from "@/lib/groups/ics";

describe("gathering calendar file", () => {
  it("escapes text", () => {
    expect(icsText("a, b; c\\d\ne")).toBe("a\\, b\\; c\\\\d\\ne");
  });

  it("folds long lines at 75 bytes without splitting Arabic letters", () => {
    const line = "SUMMARY:" + "سهرة ".repeat(30);
    const folded = foldLine(line);
    const parts = folded.split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    expect(parts.slice(1).every((p) => p.startsWith(" "))).toBe(true);
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(line);
    expect(foldLine("SHORT:1")).toBe("SHORT:1");
  });

  it("is a 3-hour event in UTC with a reminder 2 hours before", () => {
    const ics = gatheringIcs({
      groupId: "g1",
      name: "شلة",
      startIso: "2027-01-01T17:00:00.000Z",
      summary: "سهرة: شلة",
      description: "افتح سهرة",
      url: "https://example.com/groups/g1",
      now: new Date("2026-12-30T08:00:00Z"),
    });
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("UID:g1-20270101T170000Z@sahra");
    expect(ics).toContain("DTSTAMP:20261230T080000Z");
    expect(ics).toContain("DTSTART:20270101T170000Z\r\nDTEND:20270101T200000Z");
    expect(ics).toContain("TRIGGER:-PT2H");
    expect(ics).toContain("SUMMARY:سهرة: شلة");
  });
});
