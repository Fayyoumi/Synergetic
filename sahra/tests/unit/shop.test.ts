import { describe, expect, it } from "vitest";
import { EMOTES, checkEmote } from "@/lib/game/emotes";
import { levelStartXp } from "@/lib/game/levels";
import {
  REWARD_TOKENS,
  SHOP_ITEMS,
  TOKEN_PACKS,
  canPayMoney,
  checkBuy,
  checkEquip,
  earnedRewards,
  ownedStickerPacks,
} from "@/lib/game/shop";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

describe("shop catalog", () => {
  it("has unique ids, positive fixed prices and names in both languages", () => {
    const ids = [...TOKEN_PACKS.map((p) => p.id), ...SHOP_ITEMS.map((i) => i.id)];
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of TOKEN_PACKS) {
      expect(p.priceFils).toBeGreaterThan(0);
      expect((ar.shop.packs as Record<string, string>)[p.id]).toBeTruthy();
      expect((en.shop.packs as Record<string, string>)[p.id]).toBeTruthy();
    }
    for (const i of SHOP_ITEMS) {
      expect(i.price).toBeGreaterThan(0);
      expect((ar.shop.items as Record<string, { name: string }>)[i.id]?.name, i.id).toBeTruthy();
      expect((en.shop.items as Record<string, { name: string }>)[i.id]?.name, i.id).toBeTruthy();
    }
  });

  it("bigger packs are never worse value", () => {
    for (let i = 1; i < TOKEN_PACKS.length; i++) {
      expect(TOKEN_PACKS[i].tokens / TOKEN_PACKS[i].priceFils).toBeGreaterThanOrEqual(TOKEN_PACKS[i - 1].tokens / TOKEN_PACKS[i - 1].priceFils);
    }
  });

  it("every sticker pack in the shop has stickers, and every non-free sticker belongs to a shop pack", () => {
    for (const pack of SHOP_ITEMS.filter((i) => i.kind === "stickers")) {
      expect(EMOTES.some((e) => e.pack === pack.id), pack.id).toBe(true);
    }
    for (const e of EMOTES.filter((x) => x.pack !== "free")) {
      expect(SHOP_ITEMS.some((i) => i.id === e.pack && i.kind === "stickers"), e.id).toBe(true);
    }
  });
});

describe("buying and using items", () => {
  it("checks unknown items, ownership and balance", () => {
    expect(checkBuy("nope", new Set(), 999)).toBe("unknown");
    expect(checkBuy("frame_gold", new Set(["frame_gold"]), 999)).toBe("owned");
    expect(checkBuy("frame_gold", new Set(), 149)).toBe("poor");
    expect(checkBuy("frame_gold", new Set(), 150)).toBe("ok");
  });

  it("equips only owned items in their own slot", () => {
    const owned = new Set(["frame_gold", "outfit_cap"]);
    expect(checkEquip("frame", "frame_gold", owned)).toBe("ok");
    expect(checkEquip("frame", "frame_chair", owned)).toBe("not_owned");
    expect(checkEquip("frame", "outfit_cap", owned)).toBe("wrong_slot");
    expect(checkEquip("theme", "nope", owned)).toBe("unknown");
    expect(checkEquip("outfit", null, owned)).toBe("ok");
  });

  it("unlocks pack stickers only for owners", () => {
    expect(checkEmote("hala", "family")).toBe("not_owned");
    const packs = ownedStickerPacks(["stickers_jordan", "frame_gold"]);
    expect([...packs]).toEqual(["stickers_jordan"]);
    expect(checkEmote("hala", "family", packs)).toBe("ok");
  });
});

describe("real money", () => {
  const now = new Date("2026-12-28T12:00:00Z");
  it("needs a saved account and an adult birth year", () => {
    expect(canPayMoney({ isGuest: true, birthYear: 1990 }, now)).toBe("needs_account");
    expect(canPayMoney({ isGuest: false, birthYear: null }, now)).toBe("needs_birth_year");
    expect(canPayMoney({ isGuest: false, birthYear: 2010 }, now)).toBe("minor");
    // Born in 2008: 17 or 18 this year, so still treated as under 18.
    expect(canPayMoney({ isGuest: false, birthYear: 2008 }, now)).toBe("minor");
    expect(canPayMoney({ isGuest: false, birthYear: 2007 }, now)).toBe("ok");
  });
});

describe("free tokens", () => {
  it("rewards each level from 2 up, each daily challenge and each 7 days of streak", () => {
    const r = earnedRewards({ totalXp: levelStartXp(4), dailyDates: ["2026-12-01", "2026-12-01", "2026-12-02"], streak: { current: 15, lastPlayedOn: "2026-12-28" } });
    expect(r.filter((x) => x.reason === "level").map((x) => x.ref)).toEqual(["L2", "L3", "L4"]);
    expect(r.filter((x) => x.reason === "daily").map((x) => x.ref)).toEqual(["2026-12-01", "2026-12-02"]);
    expect(r.filter((x) => x.reason === "streak").map((x) => x.ref)).toEqual(["2026-12-14:1", "2026-12-14:2"]);
    expect(r.find((x) => x.reason === "level")!.tokens).toBe(REWARD_TOKENS.level);
  });

  it("gives a new player nothing, and refs stay stable as play continues", () => {
    expect(earnedRewards({ totalXp: 0, dailyDates: [], streak: { current: 6, lastPlayedOn: "2026-12-28" } })).toEqual([]);
    const a = earnedRewards({ totalXp: 0, dailyDates: [], streak: { current: 7, lastPlayedOn: "2026-12-07" } });
    const b = earnedRewards({ totalXp: 0, dailyDates: [], streak: { current: 9, lastPlayedOn: "2026-12-09" } });
    expect(a.map((x) => x.ref)).toEqual(b.map((x) => x.ref));
  });
});
