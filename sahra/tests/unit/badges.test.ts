import { describe, expect, it } from "vitest";
import { BADGE_CATALOG, bluffBadges, knowMeBadges, mafiaBadges, soloExtraBadges, sortBadges, teamTriviaBadges, whoBadges, charadesBadges } from "@/lib/game/badges";
import { BADGES } from "@/lib/game/scoring";
import type { BluffResult, BluffState } from "@/lib/game/bluff";
import { createBluffState } from "@/lib/game/bluff";
import type { KnowMeResult } from "@/lib/game/knowMe";
import type { MafiaState } from "@/lib/game/mafia";
import type { CharadesState } from "@/lib/game/charades";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

describe("badges", () => {
  it("the catalog covers the MVP badges, and every badge has a name and a hint in both languages", () => {
    for (const b of BADGES) expect(BADGE_CATALOG.map((c) => c.id)).toContain(b);
    for (const m of [ar, en] as unknown as { badges: Record<string, string>; badgeHints: Record<string, string> }[]) {
      for (const { id } of BADGE_CATALOG) {
        expect(m.badges[id], id).toBeTruthy();
        expect(m.badgeHints[id], id).toBeTruthy();
      }
    }
  });

  it("sorts and dedupes", () => {
    expect(sortBadges(["mafia_boss", "first_round", "nope", "first_round"])).toEqual(["first_round", "mafia_boss"]);
  });

  it("team trivia: the top scorer (ties share), only if someone scored", () => {
    expect(teamTriviaBadges([{ seatId: "A", points: 300 }, { seatId: "B", points: 300 }, { seatId: "C", points: 100 }])).toEqual({ A: ["team_mvp"], B: ["team_mvp"] });
    expect(teamTriviaBadges([{ seatId: "A", points: 0 }, { seatId: "B", points: 0 }])).toEqual({});
  });

  it("charades: the winning team, nothing on a draw", () => {
    const s = { teams: { A: 1, B: 2 }, teamScores: { 1: 300, 2: 100 } } as unknown as CharadesState;
    expect(charadesBadges(s)).toEqual({ A: ["charades_winner"] });
    expect(charadesBadges({ ...s, teamScores: { 1: 100, 2: 100 } } as unknown as CharadesState)).toEqual({});
  });

  it("who among us: title holders still in the game", () => {
    expect(whoBadges({ players: ["A", "B"], titles: [{ index: 0, seatId: "A", title: "x" }, { index: 1, seatId: "Z", title: "y" }] })).toEqual({ A: ["title_holder"] });
  });

  it("do you know me: right about every hot seat, at least twice", () => {
    const r = (hotSeat: string, answer: number | null, guesses: Record<string, number>): KnowMeResult => ({
      index: 0,
      hotSeat,
      answer,
      guesses,
      correct: Object.keys(guesses).filter((s) => guesses[s] === answer),
      hotPoints: 0,
    });
    const results = [r("A", 1, { B: 1, C: 0 }), r("C", 2, { A: 2, B: 2 }), r("B", null, { A: 1 })];
    expect(knowMeBadges({ players: ["A", "B", "C"], results })).toEqual({ B: ["mind_reader"] });
  });

  it("true or made up: best faker and truth every round", () => {
    const res = (truthPickers: string[], fooled: Record<string, number>): BluffResult => ({ index: 0, options: [], picks: {}, truthPickers, fooled, points: {} });
    const s: BluffState = { ...createBluffState(), players: ["A", "B", "C"], results: [res(["A", "B"], { C: 1 }), res(["A"], { C: 1, B: 1 }), res(["A", "C"], {})] };
    expect(bluffBadges(s)).toEqual({ C: ["best_faker"], A: ["truth_seeker"] });
  });

  it("mafia: surviving villagers on a village win, every Mafia player on a Mafia win", () => {
    const base = { players: ["A", "B", "C"], roles: { A: "mafia", B: "villager", C: "mukhtar" }, alive: { A: false, B: true, C: false }, log: {} } as unknown as MafiaState;
    expect(mafiaBadges({ ...base, winner: "village" })).toEqual({ B: ["mafia_survivor"] });
    expect(mafiaBadges({ ...base, winner: "mafia" })).toEqual({ A: ["mafia_boss"] });
    expect(mafiaBadges({ ...base, winner: null })).toEqual({});
  });

  it("solo extras", () => {
    expect(soloExtraBadges({ allFound: true, freezesUsed: 1 })).toEqual(["list_master", "streak_saver"]);
    expect(soloExtraBadges({ freezesUsed: 0 })).toEqual([]);
  });
});
