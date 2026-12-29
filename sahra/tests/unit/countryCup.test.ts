import { describe, expect, it } from "vitest";
import { COUNTRIES, cupWinner, isCountry, rankCup } from "@/lib/game/countryCup";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

describe("country cup", () => {
  it("has the 22 Arab League countries, named in both languages", () => {
    expect(COUNTRIES).toHaveLength(22);
    for (const c of COUNTRIES) {
      expect((ar as unknown as { countries: Record<string, string> }).countries[c], c).toBeTruthy();
      expect((en as unknown as { countries: Record<string, string> }).countries[c], c).toBeTruthy();
    }
    expect(isCountry("JO")).toBe(true);
    expect(isCountry("XX")).toBe(false);
  });

  it("ranks by average XP per active player; small countries wait", () => {
    const s = rankCup([
      { country: "JO", players: 10, xp: 1000 }, // 100
      { country: "SA", players: 3, xp: 450 }, // 150
      { country: "EG", players: 4, xp: 400 }, // 100, less total than JO
      { country: "QA", players: 2, xp: 900 }, // too few
      { country: "OM", players: 0, xp: 0 },
    ]);
    expect(s.map((r) => [r.country, r.rank, r.average])).toEqual([
      ["SA", 1, 150],
      ["JO", 2, 100],
      ["EG", 2, 100],
      ["QA", null, 450],
    ]);
    expect(cupWinner(s)).toBe("SA");
  });

  it("no winner on a tie or when nobody qualifies", () => {
    expect(cupWinner(rankCup([{ country: "JO", players: 3, xp: 300 }, { country: "PS", players: 5, xp: 500 }]))).toBeNull();
    expect(cupWinner(rankCup([{ country: "JO", players: 2, xp: 300 }]))).toBeNull();
  });
});
