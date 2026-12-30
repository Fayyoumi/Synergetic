import { describe, expect, it } from "vitest";
import { cleanComment, summarizeFeedback } from "@/lib/game/feedback";

describe("night feedback", () => {
  it("counts each face and the share of great nights", () => {
    expect(summarizeFeedback([])).toEqual({ count: 0, great: 0, ok: 0, meh: 0, greatRate: null });
    expect(summarizeFeedback([{ rating: "great" }, { rating: "great" }, { rating: "ok" }])).toEqual({ count: 3, great: 2, ok: 1, meh: 0, greatRate: 66.7 });
  });

  it("stores comments trimmed, on one line and at most 280 characters", () => {
    expect(cleanComment("  ")).toBeNull();
    expect(cleanComment(undefined)).toBeNull();
    expect(cleanComment(" حلوة \n كتير ")).toBe("حلوة كتير");
    expect(cleanComment("x".repeat(400))).toHaveLength(280);
  });
});
