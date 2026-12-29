import { describe, expect, it } from "vitest";
import {
  bestLiar,
  bluffFinal,
  bluffReducer,
  buildOptions,
  checkEntry,
  createBluffState,
  normalizeAnswer,
  pickableBy,
  validPick,
  PICK_SECONDS,
  WRITE_SECONDS,
  type BluffFact,
  type BluffState,
} from "@/lib/game/bluff";
import { seededRng } from "@/lib/game/round";

const fact: BluffFact = { id: "bluff-0001", text: "الأخطبوط عنده ____ قلوب.", answer: "ثلاث", decoys: ["قلبين", "خمس"] };
const facts = [fact, { ...fact, id: "bluff-0002", text: "رقبة الزرافة ____", answer: "الإنسان", decoys: ["الجمل", "الحصان"] }];
const ok = (r: ReturnType<typeof bluffReducer>): BluffState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const start = (players = ["A", "B", "C"]) => ok(bluffReducer(createBluffState(), { type: "start", gameId: "g", players, facts, rng: seededRng(1), now: 0 }));

describe("true or made up?", () => {
  it("compares answers loosely", () => {
    expect(normalizeAnswer("  الإنسانُ ")).toBe(normalizeAnswer("انسان"));
    expect(normalizeAnswer("٢٠٦")).toBe("206");
    expect(normalizeAnswer("مدينة الجبر!")).toBe("مدينه جبر");
  });

  it("needs 3 players and approved facts", () => {
    expect(bluffReducer(createBluffState(), { type: "start", gameId: "g", players: ["A", "B"], facts, rng: seededRng(1), now: 0 })).toEqual({ ok: false, error: "need_players" });
    expect(bluffReducer(createBluffState(), { type: "start", gameId: "g", players: ["A", "B", "C"], facts: [], rng: seededRng(1), now: 0 })).toEqual({ ok: false, error: "no_questions" });
  });

  it("refuses the real answer, empty and long fakes", () => {
    const s = start();
    const f = s.facts[0];
    expect(checkEntry(s, "A", f.answer)).toBe("too_true");
    expect(checkEntry(s, "A", "   ")).toBe("empty");
    expect(checkEntry(s, "A", "x".repeat(41))).toBe("too_long");
    expect(checkEntry(s, "Z", "شي")).toBe("not_player");
    expect(checkEntry(s, "A", "شي ثاني")).toBe("ok");
  });

  it("merges identical fakes and pads with Kassa's decoys", () => {
    const opts = buildOptions(fact, ["A", "B", "C"], { A: "أربع", B: "اربع" }, seededRng(2));
    expect(opts).toHaveLength(3);
    expect(opts.find((o) => o.truth)?.text).toBe("ثلاث");
    expect(opts.find((o) => o.authors.length === 2)?.authors).toEqual(["A", "B"]);
    expect(opts.filter((o) => o.decoy)).toHaveLength(1);
    expect(buildOptions(fact, ["A", "B", "C"], { A: "1", B: "2", C: "3" }, seededRng(2)).some((o) => o.decoy)).toBe(false);
  });

  it("plays a round: write, pick (never your own), score", () => {
    let s = start();
    const i = s.index;
    expect(bluffReducer(s, { type: "close_write", index: i, entries: { A: "أربع" }, rng: seededRng(3), now: 1000, force: true })).toEqual({ ok: false, error: "too_early" });
    s = ok(bluffReducer(s, { type: "close_write", index: i, entries: { A: "سبع", B: "تسع" }, rng: seededRng(3), now: WRITE_SECONDS * 1000, force: true }));
    expect(s.phase).toBe("pick_open");
    const truth = s.options.findIndex((o) => o.truth);
    const aFake = s.options.findIndex((o) => o.authors.includes("A"));
    const bFake = s.options.findIndex((o) => o.authors.includes("B"));
    expect(pickableBy(s.options, "A")).not.toContain(aFake);
    expect(validPick(s, "A", aFake)).toBe(false);
    // A finds the truth; B and C both fall for A's fake.
    s = ok(bluffReducer(s, { type: "close_pick", index: i, picks: { A: truth, B: aFake, C: aFake }, now: s.startedAt + 1, force: false }));
    expect(s.phase).toBe("reveal");
    expect(s.lastResult?.points).toEqual({ A: 200 + 200, B: 0, C: 0 });
    expect(s.lastResult?.fooled).toEqual({ A: 2 });
    expect(bFake).toBeGreaterThanOrEqual(0);
    s = ok(bluffReducer(s, { type: "advance", now: 99_000, joined: ["D"] }));
    expect(s.phase).toBe("write_open");
    expect(s.players).toContain("D");
    expect(s.options).toEqual([]);
  });

  it("closes the pick on time-up and ends with standings and the best liar", () => {
    let s = start();
    s = ok(bluffReducer(s, { type: "close_write", index: 0, entries: { A: "سبع", B: "تسع", C: "عشر" }, rng: seededRng(3), now: 10, force: false }));
    const cFake = s.options.findIndex((o) => o.authors.includes("C"));
    expect(bluffReducer(s, { type: "close_pick", index: 0, picks: { A: cFake }, now: s.startedAt + 1000, force: true })).toEqual({ ok: false, error: "too_early" });
    s = ok(bluffReducer(s, { type: "close_pick", index: 0, picks: { A: cFake }, now: s.startedAt + PICK_SECONDS * 1000, force: true }));
    expect(s.scores.C).toBe(100);
    s = ok(bluffReducer(s, { type: "advance", now: 1 }));
    s = ok(bluffReducer(s, { type: "close_write", index: 1, entries: {}, rng: seededRng(4), now: s.startedAt + WRITE_SECONDS * 1000, force: true }));
    expect(s.options.filter((o) => o.decoy)).toHaveLength(2);
    s = ok(bluffReducer(s, { type: "close_pick", index: 1, picks: {}, now: s.startedAt + PICK_SECONDS * 1000, force: true }));
    s = ok(bluffReducer(s, { type: "advance", now: 2 }));
    expect(s.phase).toBe("final");
    expect(bluffFinal(s)[0]).toMatchObject({ seatId: "C", points: 100, rank: 1, xp: 10 });
    expect(bestLiar(s)).toEqual({ seatId: "C", fooled: 1 });
  });

  it("ends early if fewer than 2 players remain", () => {
    let s = start();
    s = ok(bluffReducer(s, { type: "remove", seatId: "A" }));
    expect(s.phase).toBe("write_open");
    s = ok(bluffReducer(s, { type: "remove", seatId: "B" }));
    expect(s.phase).toBe("final");
  });
});
