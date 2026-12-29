import { z } from "zod";
import { EQUIP_SLOTS, type EquipSlot, type MoneyCheck } from "@/lib/game/shop";

/** What the shop screen (and the cosmetics around the app) needs about the player. */
export type ShopState = {
  tokens: number;
  owned: string[];
  equipped: Record<EquipSlot, string | null>;
  /** Tokens just added for rewards earned since the last visit (for a celebration). */
  earnedNow: number;
  /** Streak freezes held, and the most you can hold. */
  freezes: number;
  maxFreezes: number;
  /** Whether this player may pay real money, and why not. */
  money: MoneyCheck;
  /** Whether a payment provider is set up at all. */
  paymentsEnabled: boolean;
  /** The test provider is on: no real money moves. */
  testPayments: boolean;
};

export type ShopErrorCode =
  | "unconfigured"
  | "unauthenticated"
  | "bad_request"
  | "unknown_item"
  | "owned"
  | "poor"
  | "full"
  | "not_owned"
  | "wrong_slot"
  | "payments_off"
  | "needs_account"
  | "needs_birth_year"
  | "minor"
  | "not_found"
  | "server_error";

export const shopCommand = z.discriminatedUnion("action", [
  z.object({ action: z.literal("buy"), item: z.string().min(1).max(40) }),
  z.object({ action: z.literal("buy_freeze") }),
  z.object({ action: z.literal("equip"), slot: z.enum(EQUIP_SLOTS as [EquipSlot, ...EquipSlot[]]), item: z.string().min(1).max(40).nullable() }),
  z.object({ action: z.literal("order"), pack: z.string().min(1).max(40), locale: z.enum(["ar", "en"]) }),
  z.object({ action: z.literal("test_pay"), order: z.uuid(), outcome: z.enum(["paid", "cancelled"]) }),
]);
export type ShopCommand = z.infer<typeof shopCommand>;

export type ShopResponse =
  | { ok: true; shop: ShopState; checkoutUrl?: string }
  | { ok: false; error: ShopErrorCode };

/** An order as the (test) checkout page shows it. */
export type OrderView = { id: string; pack: string; tokens: number; priceFils: number; currency: string; status: "pending" | "paid" | "failed" | "cancelled"; provider: string };
