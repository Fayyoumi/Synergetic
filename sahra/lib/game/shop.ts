/**
 * The shop: fixed-price token packs (real money) and cosmetic items (priced in tokens).
 * Pure data and rules (no React or Next imports). Names live in messages `shop.*`.
 *
 * Rules (the business model, see CLAUDE.md):
 * - Sahra is free to play. Nothing here changes a score, a timer or a game result.
 * - Fixed prices shown before paying. No mystery boxes or random rewards, no stakes,
 *   no cashing out, tokens can't be sent to anyone.
 * - Real money needs a saved account (so purchases are never lost) and an adult:
 *   no birth year or under 18 means no real-money purchase. Free tokens still work.
 * - The database enforces balances and ownership too (`shop_buy`, `wallet_grant`).
 */

import { levelFor } from "./levels";

export type TokenPackId = "handful" | "glass" | "teapot" | "tray";
export type TokenPack = { id: TokenPackId; tokens: number; bonusPct: number; /** Price incl. tax, in fils (1 JOD = 1000 fils). */ priceFils: number };

/** Example prices from the revenue plan; change them here only. */
export const TOKEN_PACKS: readonly TokenPack[] = [
  { id: "handful", tokens: 100, bonusPct: 0, priceFils: 990 },
  { id: "glass", tokens: 550, bonusPct: 10, priceFils: 4990 },
  { id: "teapot", tokens: 1200, bonusPct: 20, priceFils: 9990 },
  { id: "tray", tokens: 2600, bonusPct: 30, priceFils: 19990 },
];
export const CURRENCY = "JOD";

export type ItemKind = "stickers" | "frame" | "outfit" | "theme";
export type ShopItem = { id: string; kind: ItemKind; /** Price in tokens. */ price: number };

export const SHOP_ITEMS: readonly ShopItem[] = [
  { id: "stickers_jordan", kind: "stickers", price: 300 },
  { id: "stickers_kassa", kind: "stickers", price: 200 },
  { id: "frame_gold", kind: "frame", price: 150 },
  { id: "frame_chair", kind: "frame", price: 200 },
  { id: "frame_lights", kind: "frame", price: 250 },
  { id: "outfit_shemagh", kind: "outfit", price: 400 },
  { id: "outfit_cap", kind: "outfit", price: 300 },
  { id: "theme_gold", kind: "theme", price: 500 },
];
/**
 * The streak freeze ("الترمس"): a use-up item, not a cosmetic. It covers one missed day of
 * the daily play streak (rules in dayStreak.ts). Fixed price, at most MAX_FREEZES held.
 */
export const STREAK_FREEZE = { id: "streak_freeze", price: 50 } as const;
export type FreezeCheck = "ok" | "full" | "poor";
export function checkBuyFreeze(held: number, balance: number, max: number): FreezeCheck {
  if (held >= max) return "full";
  return balance >= STREAK_FREEZE.price ? "ok" : "poor";
}
export const ITEM_KINDS: readonly ItemKind[] = ["stickers", "frame", "outfit", "theme"];
/** Kinds you wear or use one at a time. Sticker packs are always on once owned. */
export type EquipSlot = "frame" | "outfit" | "theme";
export const EQUIP_SLOTS: readonly EquipSlot[] = ["frame", "outfit", "theme"];

export function packById(id: string): TokenPack | undefined {
  return TOKEN_PACKS.find((p) => p.id === id);
}
export function itemById(id: string): ShopItem | undefined {
  return SHOP_ITEMS.find((i) => i.id === id);
}

export type BuyCheck = "ok" | "unknown" | "owned" | "poor";
export function checkBuy(itemId: string, owned: ReadonlySet<string>, balance: number): BuyCheck {
  const item = itemById(itemId);
  if (!item) return "unknown";
  if (owned.has(itemId)) return "owned";
  return balance >= item.price ? "ok" : "poor";
}

export type EquipCheck = "ok" | "unknown" | "wrong_slot" | "not_owned";
/** `itemId` null takes the slot off. */
export function checkEquip(slot: EquipSlot, itemId: string | null, owned: ReadonlySet<string>): EquipCheck {
  if (itemId === null) return "ok";
  const item = itemById(itemId);
  if (!item) return "unknown";
  if (item.kind !== slot) return "wrong_slot";
  return owned.has(itemId) ? "ok" : "not_owned";
}

export type MoneyCheck = "ok" | "needs_account" | "needs_birth_year" | "minor";
/**
 * May this player pay real money? Guests must save an account first, and players must
 * give a birth year showing 18 or over (counted conservatively: year difference > 18).
 */
export function canPayMoney(p: { isGuest: boolean; birthYear: number | null }, now = new Date()): MoneyCheck {
  if (p.isGuest) return "needs_account";
  if (p.birthYear == null) return "needs_birth_year";
  return now.getFullYear() - p.birthYear <= 18 ? "minor" : "ok";
}

/** Free tokens for playing (examples from the revenue plan). */
export const REWARD_TOKENS = { level: 25, daily: 5, streak: 30 } as const;
export const STREAK_REWARD_DAYS = 7;
export type RewardReason = keyof typeof REWARD_TOKENS;
export type Reward = { reason: RewardReason; ref: string; tokens: number };

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Every reward this player has earned so far. Each has a stable ref, so the database
 * grants it once however often this runs (already-granted ones are skipped there):
 * - each level reached from 2 up: `L{n}`;
 * - each daily challenge played: its date;
 * - every 7 days in a day streak: `{streak start date}:{k}`.
 */
export function earnedRewards(p: {
  totalXp: number;
  dailyDates: readonly string[];
  streak: { current: number; lastPlayedOn: string | null };
}): Reward[] {
  const out: Reward[] = [];
  const level = levelFor(p.totalXp).level;
  for (let n = 2; n <= level; n++) out.push({ reason: "level", ref: `L${n}`, tokens: REWARD_TOKENS.level });
  for (const date of new Set(p.dailyDates)) out.push({ reason: "daily", ref: date, tokens: REWARD_TOKENS.daily });
  if (p.streak.lastPlayedOn && p.streak.current >= STREAK_REWARD_DAYS) {
    const start = addDays(p.streak.lastPlayedOn, -(p.streak.current - 1));
    for (let k = 1; k <= Math.floor(p.streak.current / STREAK_REWARD_DAYS); k++) {
      out.push({ reason: "streak", ref: `${start}:${k}`, tokens: REWARD_TOKENS.streak });
    }
  }
  return out;
}

/** Owned sticker packs, as the emote rules expect them. */
export function ownedStickerPacks(owned: Iterable<string>): Set<string> {
  return new Set([...owned].filter((id) => itemById(id)?.kind === "stickers"));
}
