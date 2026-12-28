import { describe, expect, it } from "vitest";
import {
  EMOTES,
  EMOTE_SHOW_MS,
  MAX_ON_SCREEN,
  availableEmotes,
  checkEmote,
  expireFloaters,
  moodAllows,
  pushFloater,
  type Floater,
} from "@/lib/game/emotes";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

describe("emotes", () => {
  it("has unique ids and a label in both languages for every word sticker", () => {
    const ids = EMOTES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of EMOTES) {
      expect((ar.emotes.items as Record<string, string>)[e.id], e.id).toBeTruthy();
      expect((en.emotes.items as Record<string, string>)[e.id], e.id).toBeTruthy();
      if (e.kind === "kassa") expect(e.face).toBeDefined();
    }
  });

  it("gives everyone a free Family-safe set", () => {
    const family = availableEmotes("family");
    expect(family.length).toBeGreaterThanOrEqual(6);
    expect(family.every((e) => e.mood === "family" && e.pack === "free")).toBe(true);
  });

  it("never allows a cheekier sticker than the room's mood", () => {
    expect(moodAllows("family", "friends")).toBe(false);
    expect(moodAllows("friends", "family")).toBe(true);
    expect(moodAllows("roast", "friends")).toBe(true);
    expect(checkEmote("easy", "family")).toBe("mood");
    expect(checkEmote("easy", "friends")).toBe("ok");
    expect(availableEmotes("friends").length).toBeGreaterThan(availableEmotes("family").length);
  });

  it("refuses unknown stickers and shop packs the player doesn't own", () => {
    expect(checkEmote("nope", "roast")).toBe("unknown");
    // A pack id that isn't free needs to be owned (shop, Milestone 11).
    const paid = { ...EMOTES[0], id: "x", pack: "jordan_sayings" };
    EMOTES_WITH(paid, () => {
      expect(checkEmote("x", "family")).toBe("not_owned");
      expect(checkEmote("x", "family", new Set(["jordan_sayings"]))).toBe("ok");
    });
  });

  it("keeps stickers on screen for a while, drops duplicates and caps the count", () => {
    const f = (key: string, at: number): Floater => ({ key, emote: "haha", seatId: "s", at });
    let list: Floater[] = [];
    list = pushFloater(list, f("a", 0), 0);
    list = pushFloater(list, f("a", 0), 10); // the same broadcast twice
    expect(list).toHaveLength(1);
    for (let i = 0; i < 20; i++) list = pushFloater(list, f(`k${i}`, 100 + i), 100 + i);
    expect(list).toHaveLength(MAX_ON_SCREEN);
    expect(list.at(-1)!.key).toBe("k19");
    expect(expireFloaters(list, 100 + EMOTE_SHOW_MS + 50)).toHaveLength(0);
    const same = expireFloaters(list, 120);
    expect(same).toBe(list); // unchanged list keeps its identity (no re-render)
  });
});

/** Temporarily adds a sticker to the catalog. */
function EMOTES_WITH(extra: (typeof EMOTES)[number], run: () => void) {
  const list = EMOTES as unknown as (typeof EMOTES)[number][];
  list.push(extra);
  try {
    run();
  } finally {
    list.pop();
  }
}
