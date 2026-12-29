import { describe, expect, it } from "vitest";
import { seededRng } from "@/lib/game/round";
import { ALL_BONUS, ROUNDS, answer, createMapQuizState, mapQuizPoints, maxMapQuizPoints, next, secondsLeft, type MapSet, type MapQuizState } from "@/lib/game/mapQuiz";
import maps from "@/content/maps.json";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { COUNTRIES } from "@/lib/game/countryCup";
import { mapSetSchema } from "@/lib/content/schemas";

const map: MapSet = { id: "map-0001", title: "t", width: 10, height: 10, regions: Array.from({ length: 12 }, (_, i) => ({ id: `JO-${i}`, name: `r${i}`, name_en: `r${i}`, path: "M0 0Z", cx: 0, cy: 0, small: false })) };
const start = () => createMapQuizState(map, seededRng(3), 0);
const ok = (r: ReturnType<typeof answer>) => {
  if (!r.ok) throw new Error(r.error);
  return r;
};

describe("map quiz", () => {
  it("asks ROUNDS distinct regions out of a shuffled map", () => {
    const s = start();
    expect(s.order).toHaveLength(ROUNDS);
    expect(new Set(s.order).size).toBe(ROUNDS);
    expect([...s.keys].sort()).toEqual(map.regions.map((r) => r.id).sort());
  });

  it("scores 100 + 10 per second left; wrong, timeout and late taps score 0", () => {
    let s = start();
    expect(secondsLeft(s, 2500)).toBe(8);
    const r = ok(answer(s, 0, s.order[0], 2500));
    expect(r.answer).toMatchObject({ correct: true, points: 180 });
    expect(answer(r.state, 0, 0, 2600)).toEqual({ ok: false, error: "wrong_phase" });
    s = next(r.state, 3000)!;
    expect(answer(s, 0, 1, 3100)).toEqual({ ok: false, error: "stale" });
    const wrong = s.order[1] === 0 ? 1 : 0;
    expect(ok(answer(s, 1, wrong, 4000)).answer).toMatchObject({ correct: false, points: 0 });
    expect(ok(answer(s, 1, null, 13_000)).answer).toMatchObject({ correct: false, points: 0, picked: null });
    expect(ok(answer(s, 1, s.order[1], 3000 + 11_000)).answer).toMatchObject({ correct: true, points: 100 }); // in the grace: 0 s left
    expect(ok(answer(s, 1, s.order[1], 3000 + 12_000)).answer).toMatchObject({ correct: false, picked: null });
    expect(answer(s, 1, 99, 3100)).toEqual({ ok: false, error: "bad_pick" });
  });

  it("all right earns the bonus; the game finishes after the last reveal", () => {
    let s: MapQuizState = start();
    for (let i = 0; i < ROUNDS; i++) {
      s = ok(answer(s, i, s.order[i], s.startedAt)).state;
      s = next(s, s.startedAt)!;
    }
    expect(s.phase).toBe("finished");
    expect(mapQuizPoints(s)).toEqual({ points: maxMapQuizPoints(ROUNDS), correct: ROUNDS, allRight: true });
    expect(maxMapQuizPoints(ROUNDS)).toBe(ROUNDS * 200 + ALL_BONUS);
  });

  it("the Jordan map has the 12 governorates, named like the lists", () => {
    expect(maps[0].regions.map((r) => r.name).sort()).toEqual(["إربد", "البلقاء", "الزرقاء", "الطفيلة", "العقبة", "الكرك", "المفرق", "جرش", "عجلون", "عمّان", "مادبا", "معان"].sort());
    expect(maps[0].status).toBe("draft");
  });

  it("the Arab-world map has the 22 Arab League countries, named as in the country cup", () => {
    const arab = maps[1];
    expect(arab.regions.map((r) => r.id).sort()).toEqual([...COUNTRIES].sort());
    for (const r of arab.regions) {
      expect(r.name).toBe(ar.countries[r.id as keyof typeof ar.countries]);
      expect(r.name_en).toBe(en.countries[r.id as keyof typeof en.countries]);
    }
    expect(arab.status).toBe("draft");
  });

  it("every small region has a tap target that doesn't overlap another", () => {
    for (const raw of maps) {
      const m = mapSetSchema.parse(raw);
      const taps = m.regions.filter((r) => r.small).map((r) => [r.tx!, r.ty!]);
      for (let a = 0; a < taps.length; a++)
        for (let b = a + 1; b < taps.length; b++) expect(Math.hypot(taps[a][0] - taps[b][0], taps[a][1] - taps[b][1])).toBeGreaterThan(m.tap_r * 2 + 4);
    }
  });
});
