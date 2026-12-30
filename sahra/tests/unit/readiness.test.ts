import { describe, expect, it } from "vitest";
import { READINESS, readiness, readinessState } from "@/lib/admin/readiness";

describe("pilot readiness", () => {
  it("is blocked below the minimum, can start from it, ready at the target", () => {
    const item = { min: 5, good: 150 };
    expect(readinessState(4, item)).toBe("blocked");
    expect(readinessState(5, item)).toBe("can_start");
    expect(readinessState(149, item)).toBe("can_start");
    expect(readinessState(150, item)).toBe("ready");
  });

  it("nothing approved blocks every game except the optional Kassa lines", () => {
    const r = readiness({});
    expect(r.rows).toHaveLength(READINESS.length);
    expect(r.blocked).toBe(READINESS.filter((i) => !i.optional).length);
    // Kassa's lines have a built-in fallback, so zero still "can start".
    expect(r.rows.find((x) => x.key === "kassa")?.state).toBe("can_start");
  });

  it("counts what's missing to the target and the drafts waiting", () => {
    const r = readiness({ questions: { approved: 40, drafts: 12 }, maps: { approved: 2, drafts: 0 } });
    const trivia = r.rows.find((x) => x.key === "trivia")!;
    expect(trivia).toMatchObject({ approved: 40, drafts: 12, state: "can_start", missing: 110 });
    expect(r.rows.find((x) => x.key === "maps")).toMatchObject({ state: "ready", missing: 0 });
    expect(r.ready).toBe(1);
  });

  it("every minimum is at most its target", () => {
    for (const i of READINESS) expect(i.min).toBeLessThanOrEqual(i.good);
  });
});
