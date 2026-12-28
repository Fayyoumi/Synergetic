import { describe, expect, it } from "vitest";
import {
  DAY_SECONDS,
  NIGHT_SECONDS,
  POINTS,
  createMafiaState,
  mafiaFinal,
  mafiaReducer,
  roleDeck,
  totalPoints,
  validNightTarget,
  winnerOf,
  type MafiaAction,
  type MafiaRole,
  type MafiaState,
} from "@/lib/game/mafia";
import { seededRng } from "@/lib/game/round";

const run = (s: MafiaState, a: MafiaAction): MafiaState => {
  const r = mafiaReducer(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const rng = seededRng(7);

/** A game with fixed roles: A mafia, B mukhtar, C hakim, D umm_arif, E villager, F villager. */
function fixed(roles: MafiaRole[] = ["mafia", "mukhtar", "hakim", "umm_arif", "villager", "villager"]): MafiaState {
  const players = roles.map((_, i) => "ABCDEFGHIJKL"[i]);
  const s = run(createMafiaState(), { type: "start", gameId: "g", players, rng, now: 0 });
  return { ...s, phase: "night", roles: Object.fromEntries(players.map((p, i) => [p, roles[i]])) };
}

describe("mafia roles", () => {
  it("deals the right roles for 5 to 12 players", () => {
    for (let n = 5; n <= 12; n++) {
      const deck = roleDeck(n);
      expect(deck).toHaveLength(n);
      const count = (r: MafiaRole) => deck.filter((x) => x === r).length;
      expect(count("mafia")).toBe(n <= 7 ? 1 : n <= 10 ? 2 : 3);
      expect(count("mukhtar")).toBe(1);
      expect(count("hakim")).toBe(1);
      expect(count("umm_arif")).toBe(n >= 6 ? 1 : 0);
      expect(count("nosy")).toBe(n >= 7 ? 1 : 0);
      // The Mafia never start with a majority.
      expect(count("mafia")).toBeLessThan(n - count("mafia"));
    }
  });

  it("needs 5 to 12 players and gives everyone a role", () => {
    expect(mafiaReducer(createMafiaState(), { type: "start", gameId: "g", players: ["a", "b", "c", "d"], rng, now: 0 })).toEqual({ ok: false, error: "need_players" });
    const s = run(createMafiaState(), { type: "start", gameId: "g", players: ["a", "b", "c", "d", "e"], rng, now: 0 });
    expect(s.phase).toBe("roles");
    expect(Object.keys(s.roles).sort()).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("moves to the night once everyone has seen their role", () => {
    let s = run(createMafiaState(), { type: "start", gameId: "g", players: ["a", "b", "c", "d", "e"], rng, now: 0 });
    for (const p of ["a", "b", "c", "d"]) s = run(s, { type: "ready", seatId: p, now: 5 });
    expect(s.phase).toBe("roles");
    s = run(s, { type: "ready", seatId: "e", now: 9 });
    expect(s.phase).toBe("night");
    expect(s.startedAt).toBe(9);
  });
});

describe("the night", () => {
  it("waits for everyone (or the timer) before resolving", () => {
    const s = fixed();
    expect(mafiaReducer(s, { type: "night", actions: { A: "E" }, rng, now: 1000, force: true })).toEqual({ ok: false, error: "too_early" });
    const done = run(s, { type: "night", actions: { A: "E" }, rng, now: NIGHT_SECONDS * 1000, force: true });
    expect(done.lastNight).toMatchObject({ target: "E", killed: "E", saved: false });
    expect(done.alive.E).toBe(false);
  });

  it("the Mukhtar saves the Mafia's target and earns the protect points", () => {
    const s = run(fixed(), { type: "night", actions: { A: "E", B: "E", C: "F", D: "F", E: "A", F: "A" }, rng, now: 10, force: false });
    expect(s.lastNight).toMatchObject({ target: "E", killed: null, saved: true });
    expect(s.alive.E).toBe(true);
    expect(s.log.B.map((e) => e.reason)).toEqual(["protect", "survive"]);
    expect(totalPoints(s.log.B)).toBe(POINTS.protect + POINTS.survive);
  });

  it("the Mukhtar can't protect the same player two nights in a row", () => {
    const s = { ...fixed(), lastProtected: "E" };
    expect(validNightTarget(s, "B", "E")).toBe(false);
    expect(validNightTarget(s, "B", "B")).toBe(true);
    const after = run(s, { type: "night", actions: { A: "E", B: "E", C: "F", D: "F", E: "A", F: "A" }, rng, now: 10, force: false });
    expect(after.lastNight?.killed).toBe("E");
  });

  it("the Mafia can't target each other, others can't target themselves", () => {
    const s = fixed(["mafia", "mafia", "mukhtar", "hakim", "villager", "villager", "villager", "villager"]);
    expect(validNightTarget(s, "A", "B")).toBe(false);
    expect(validNightTarget(s, "D", "D")).toBe(false);
    expect(validNightTarget(s, "E", null)).toBe(true);
  });

  it("two Mafia who disagree: the most votes wins, a tie goes to the earliest seat", () => {
    const s = fixed(["mafia", "mafia", "mukhtar", "hakim", "villager", "villager", "villager", "villager"]);
    const a = run(s, { type: "night", actions: { A: "H", B: "E" }, rng, now: NIGHT_SECONDS * 1000, force: true });
    expect(a.lastNight?.killed).toBe("E");
  });

  it("الحكيم learns who is Mafia and scores for finding one; الجار الفضولي sees who went out", () => {
    const s = fixed(["mafia", "mukhtar", "hakim", "nosy", "umm_arif", "villager", "villager"]);
    const n = run(s, { type: "night", actions: { A: "F", B: "G", C: "A", D: "B", E: "C", F: "A", G: "A" }, rng, now: 1, force: false });
    expect(n.notes.C).toEqual([{ kind: "check", round: 1, target: "A", isMafia: true }]);
    expect(n.log.C.some((e) => e.reason === "reveal")).toBe(true);
    expect(n.notes.D).toEqual([{ kind: "watch", round: 1, target: "B", wentOut: true }]);
    // A villager watched (or one who chose no one) never "went out".
    const m = run(s, { type: "night", actions: { A: "F", B: "G", C: "A", D: "G", E: "C", F: "A", G: "A" }, rng, now: 1, force: false });
    expect(m.notes.D?.[0]).toMatchObject({ wentOut: false });
  });

  it("أم العريف hears a rumour naming one Mafia and one other player", () => {
    const s = run(fixed(), { type: "night", actions: { A: "E", B: "F", C: "B", D: "B", E: "A", F: "A" }, rng, now: 1, force: false });
    const rumour = s.notes.D?.[0];
    expect(rumour?.kind).toBe("rumour");
    if (rumour?.kind !== "rumour") return;
    const roles = rumour.pair.map((p) => s.roles[p]);
    expect(roles.filter((r) => r === "mafia")).toHaveLength(1);
    expect(rumour.pair).not.toContain("D");
    expect(rumour.pair.every((p) => s.alive[p])).toBe(true);
  });

  it("everyone still in earns survival points; the one taken out doesn't", () => {
    const s = run(fixed(), { type: "night", actions: { A: "E", B: "F", C: "F", D: "F", E: "A", F: "A" }, rng, now: 1, force: false });
    expect(s.phase).toBe("morning");
    for (const p of ["A", "B", "C", "D", "F"]) expect(s.log[p]?.some((e) => e.reason === "survive")).toBe(true);
    expect(s.log.E ?? []).toEqual([]);
  });
});

describe("the day vote", () => {
  const morning = () => {
    const n = run(fixed(), { type: "night", actions: { A: "F", B: "E", C: "B", D: "B", E: "A", F: "A" }, rng, now: 1, force: false });
    return run(n, { type: "advance", now: 100 }); // day, F is out
  };

  it("exiles the single top choice and says whether they were Mafia; correct voters score", () => {
    const d = morning();
    const v = run(d, { type: "day", votes: { A: "B", B: "A", C: "A", D: "A", E: "A" }, now: 200, force: false });
    // Exiling the only Mafia ends the game.
    expect(v.lastDay).toMatchObject({ exiled: "A", exiledWasMafia: true });
    expect(v.phase).toBe("final");
    expect(v.winner).toBe("village");
    expect(v.log.C.some((e) => e.reason === "vote")).toBe(true);
    expect(v.log.A.some((e) => e.reason === "vote")).toBe(false);
  });

  it("a tie, or more skips than votes, exiles nobody", () => {
    const d = morning();
    const tie = run(d, { type: "day", votes: { A: "B", B: "A", C: "A", D: "B", E: null }, now: 200, force: false });
    expect(tie.lastDay?.exiled).toBeNull();
    expect(tie.phase).toBe("verdict");
    const skip = run(d, { type: "day", votes: { A: "B", B: null, C: null, D: null, E: "C" }, now: 200, force: false });
    expect(skip.lastDay?.exiled).toBeNull();
  });

  it("an innocent exile moves on to the next night", () => {
    const d = morning();
    const v = run(d, { type: "day", votes: { A: "E", B: "E", C: "E", D: "A", E: "A" }, now: 200, force: false });
    expect(v.lastDay).toMatchObject({ exiled: "E", exiledWasMafia: false });
    expect(v.phase).toBe("verdict");
    const next = run(v, { type: "advance", now: 300 });
    expect(next).toMatchObject({ phase: "night", round: 2 });
  });

  it("waits for every vote unless the time is up", () => {
    const d = morning();
    expect(mafiaReducer(d, { type: "day", votes: { A: "B" }, now: 1000, force: true })).toEqual({ ok: false, error: "too_early" });
    const late = run(d, { type: "day", votes: { A: "B" }, now: 100 + DAY_SECONDS * 1000, force: true });
    expect(late.phase).toBe("verdict");
  });
});

describe("winning and points", () => {
  it("the Mafia win when they are as many as everyone else, and score the win", () => {
    const s = fixed(["mafia", "mukhtar", "hakim", "villager", "villager"]);
    const alive = { A: true, B: true, C: false, D: false, E: false };
    expect(winnerOf({ ...s, alive })).toBe("mafia");
    const n = run({ ...s, alive: { ...alive, C: true } }, { type: "night", actions: { A: "C", B: "B", C: "A" }, rng, now: 1, force: false });
    expect(n.winner).toBe("mafia");
    expect(n.log.A.some((e) => e.reason === "mafiaWin" && e.points === POINTS.mafiaWin)).toBe(true);
    expect(n.log.B?.some((e) => e.reason === "villageWin") ?? false).toBe(false);
  });

  it("a removed player is out; the final lists points and XP for everyone", () => {
    const s = run(fixed(), { type: "remove", seatId: "A" });
    expect(s.winner).toBe("village");
    const final = mafiaFinal(s);
    expect(final).toHaveLength(6);
    const b = final.find((f) => f.seatId === "B")!;
    expect(b.points).toBe(POINTS.villageWin);
    expect(b.xp).toBe(POINTS.villageWin / 10);
    expect(final.find((f) => f.seatId === "A")!.points).toBe(0);
  });

  it("goes back to the lobby only from the final", () => {
    expect(mafiaReducer(fixed(), { type: "lobby" })).toEqual({ ok: false, error: "wrong_phase" });
    const done = run(fixed(), { type: "remove", seatId: "A" });
    expect(run(done, { type: "lobby" }).phase).toBe("lobby");
  });
});
