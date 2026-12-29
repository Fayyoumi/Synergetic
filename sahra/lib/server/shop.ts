import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { localDate, MAX_FREEZES } from "@/lib/game/dayStreak";
import { canPayMoney, checkEquip, earnedRewards, itemById, packById, CURRENCY, STREAK_FREEZE, type EquipSlot } from "@/lib/game/shop";
import type { OrderView, ShopErrorCode, ShopState } from "@/lib/shop/api";
import { logEvent } from "./events";
import { getPaymentProvider } from "./payments";

type Result<T> = { ok: true; value: T } | { ok: false; error: ShopErrorCode };
type WalletRow = { tokens: number; streak_freezes: number; equipped_frame: string | null; equipped_outfit: string | null; equipped_theme: string | null };

/** The shop, run with the service role after the route has identified the player. */
export class ShopService {
  constructor(
    private db: SupabaseClient,
    private userId: string,
    private isGuest: boolean,
  ) {}

  /** Credits every free-token reward earned so far (each only once). Returns tokens added. */
  private async syncRewards(): Promise<number> {
    const [{ data: p }, { data: dailies }] = await Promise.all([
      this.db.from("profiles").select("total_xp, current_streak, last_played_on").eq("id", this.userId).maybeSingle(),
      this.db
        .from("games")
        .select("settings")
        .eq("profile_id", this.userId)
        .eq("type", "trivia_daily")
        .not("ended_at", "is", null)
        .order("started_at", { ascending: false })
        .limit(400),
    ]);
    if (!p) return 0;
    const rewards = earnedRewards({
      totalXp: p.total_xp,
      dailyDates: (dailies ?? []).map((g: { settings: { date?: string } }) => g.settings?.date).filter((d): d is string => !!d),
      streak: { current: p.current_streak, lastPlayedOn: p.last_played_on },
    });
    if (rewards.length === 0) return 0;
    const { data, error } = await this.db.rpc("wallet_grant_many", { p_profile: this.userId, p_rewards: rewards });
    if (error) throw error;
    const added = (data as number) ?? 0;
    if (added > 0) void logEvent("tokens_earned", { tokens: added }, { profileId: this.userId });
    return added;
  }

  async state(earnedNow = 0): Promise<ShopState> {
    const [{ data: wallet }, { data: owned }, { data: profile }] = await Promise.all([
      this.db.from("wallets").select("tokens, streak_freezes, equipped_frame, equipped_outfit, equipped_theme").eq("profile_id", this.userId).maybeSingle<WalletRow>(),
      this.db.from("owned_items").select("item_id").eq("profile_id", this.userId).order("acquired_at"),
      this.db.from("profiles").select("birth_year").eq("id", this.userId).maybeSingle<{ birth_year: number | null }>(),
    ]);
    const provider = getPaymentProvider();
    return {
      tokens: wallet?.tokens ?? 0,
      owned: (owned ?? []).map((o: { item_id: string }) => o.item_id),
      equipped: { frame: wallet?.equipped_frame ?? null, outfit: wallet?.equipped_outfit ?? null, theme: wallet?.equipped_theme ?? null },
      earnedNow,
      freezes: wallet?.streak_freezes ?? 0,
      maxFreezes: MAX_FREEZES,
      money: canPayMoney({ isGuest: this.isGuest, birthYear: profile?.birth_year ?? null }),
      paymentsEnabled: provider !== null,
      testPayments: provider?.test ?? false,
    };
  }

  /** The shop as the player sees it now, after crediting any new rewards. */
  async visit(): Promise<ShopState> {
    return this.state(await this.syncRewards());
  }

  async buy(itemId: string): Promise<Result<ShopState>> {
    const item = itemById(itemId);
    if (!item) return { ok: false, error: "unknown_item" };
    // Only the database decides, under a row lock: an earlier read of the wallet and the items
    // could straddle a parallel purchase and give the wrong reason ("poor" instead of "owned").
    const { data, error } = await this.db.rpc("shop_buy", { p_profile: this.userId, p_item: item.id, p_price: item.price });
    if (error) throw error;
    if (data !== "ok") return { ok: false, error: data === "owned" ? "owned" : "poor" };
    void logEvent("item_bought", { item: item.id, kind: item.kind, price: item.price }, { profileId: this.userId });
    return { ok: true, value: await this.state() };
  }

  /** Buys one streak freeze. The database checks the balance and the limit under a row lock. */
  async buyFreeze(): Promise<Result<ShopState>> {
    const { data, error } = await this.db.rpc("shop_buy_freeze", { p_profile: this.userId, p_price: STREAK_FREEZE.price, p_max: MAX_FREEZES });
    if (error) throw error;
    if (data !== "ok") return { ok: false, error: data === "full" ? "full" : "poor" };
    void logEvent("item_bought", { item: STREAK_FREEZE.id, kind: "freeze", price: STREAK_FREEZE.price }, { profileId: this.userId });
    return { ok: true, value: await this.state() };
  }

  async equip(slot: EquipSlot, itemId: string | null): Promise<Result<ShopState>> {
    const before = await this.state();
    const check = checkEquip(slot, itemId, new Set(before.owned));
    if (check === "unknown") return { ok: false, error: "unknown_item" };
    if (check !== "ok") return { ok: false, error: check };
    const { data, error } = await this.db.rpc("shop_equip", { p_profile: this.userId, p_slot: slot, p_item: itemId });
    if (error) throw error;
    if (!data) return { ok: false, error: "not_owned" };
    void logEvent("item_equipped", { slot, item: itemId }, { profileId: this.userId });
    return { ok: true, value: await this.state() };
  }

  /** Starts a real-money purchase of a token pack: creates the order, returns the checkout URL. */
  async order(packId: string, locale: "ar" | "en"): Promise<Result<{ shop: ShopState; url: string }>> {
    const pack = packById(packId);
    if (!pack) return { ok: false, error: "unknown_item" };
    const shop = await this.state();
    if (shop.money !== "ok") return { ok: false, error: shop.money };
    const provider = getPaymentProvider();
    if (!provider) return { ok: false, error: "payments_off" };
    const { data: order, error } = await this.db
      .from("shop_orders")
      .insert({ profile_id: this.userId, pack_id: pack.id, tokens: pack.tokens, price_fils: pack.priceFils, currency: CURRENCY, provider: provider.id })
      .select("id")
      .single<{ id: string }>();
    if (error || !order) throw error ?? new Error("order insert failed");
    const checkout = await provider.createCheckout({ orderId: order.id, packId: pack.id, tokens: pack.tokens, priceFils: pack.priceFils, currency: CURRENCY, locale });
    if (checkout.providerRef) await this.db.from("shop_orders").update({ provider_ref: checkout.providerRef }).eq("id", order.id);
    void logEvent("order_created", { pack: pack.id, price_fils: pack.priceFils, provider: provider.id, local_day: localDate(new Date()) }, { profileId: this.userId });
    return { ok: true, value: { shop, url: checkout.url } };
  }

  async getOrder(orderId: string): Promise<OrderView | null> {
    const { data } = await this.db
      .from("shop_orders")
      .select("id, pack_id, tokens, price_fils, currency, status, provider")
      .eq("id", orderId)
      .eq("profile_id", this.userId)
      .maybeSingle();
    if (!data) return null;
    return { id: data.id, pack: data.pack_id, tokens: data.tokens, priceFils: data.price_fils, currency: data.currency, status: data.status, provider: data.provider };
  }

  /** The test provider's "pay" / "cancel" buttons. Refused unless the test provider is on. */
  async testPay(orderId: string, outcome: "paid" | "cancelled"): Promise<Result<ShopState>> {
    const provider = getPaymentProvider();
    if (!provider?.test) return { ok: false, error: "payments_off" };
    const order = await this.getOrder(orderId);
    if (!order || order.provider !== provider.id) return { ok: false, error: "not_found" };
    if (outcome === "paid") {
      const { data, error } = await this.db.rpc("shop_order_paid", { p_order: order.id, p_provider_ref: null });
      if (error) throw error;
      if (data) void logEvent("order_paid", { pack: order.pack, price_fils: order.priceFils, provider: provider.id }, { profileId: this.userId });
    } else {
      const { data } = await this.db.from("shop_orders").update({ status: "cancelled" }).eq("id", order.id).eq("status", "pending").select("id");
      if (data?.length) void logEvent("order_cancelled", { pack: order.pack }, { profileId: this.userId });
    }
    return { ok: true, value: await this.state() };
  }
}
