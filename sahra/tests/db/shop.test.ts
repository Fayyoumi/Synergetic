import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { as, createTestDatabase, TEST_DATABASE_URL } from "./helpers";

const P = "00000000-0000-0000-0000-0000000005a1";
const OTHER = "00000000-0000-0000-0000-0000000005a2";

describe.skipIf(!TEST_DATABASE_URL)("database: shop and wallet", () => {
  let db: Client;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    ({ client: db, drop } = await createTestDatabase());
    for (const id of [P, OTHER]) await db.query("insert into auth.users (id) values ($1)", [id]);
  }, 60_000);
  afterAll(async () => drop?.());

  const tokens = async (id = P) => (await db.query("select tokens from wallets where profile_id = $1", [id])).rows[0]?.tokens ?? 0;
  const grant = async (n: number, reason: string, ref: string) =>
    (await db.query("select public.wallet_grant($1, $2, $3, $4) as ok", [P, n, reason, ref])).rows[0].ok as boolean;
  const buy = async (item: string, price: number) => (await db.query("select public.shop_buy($1, $2, $3) as r", [P, item, price])).rows[0].r as string;

  it("credits each reward once", async () => {
    expect(await grant(25, "level", "L2")).toBe(true);
    expect(await grant(25, "level", "L2")).toBe(false);
    const added = (
      await db.query("select public.wallet_grant_many($1, $2::jsonb) as n", [
        P,
        JSON.stringify([{ reason: "level", ref: "L2", tokens: 25 }, { reason: "daily", ref: "2026-12-28", tokens: 5 }]),
      ])
    ).rows[0].n;
    expect(added).toBe(5);
    expect(await tokens()).toBe(30);
  });

  it("refuses non-positive grants and fake purchase credits", async () => {
    await expect(grant(0, "grant", "x")).rejects.toThrow(/positive/);
    await expect(grant(-5, "grant", "x")).rejects.toThrow(/positive/);
    await expect(grant(5, "purchase", "x")).rejects.toThrow(/shop_buy/);
  });

  it("buys with tokens: refuses when too poor, takes the price once, never twice", async () => {
    expect(await buy("frame_gold", 150)).toBe("poor");
    await grant(200, "grant", "test-1");
    expect(await buy("frame_gold", 150)).toBe("ok");
    expect(await buy("frame_gold", 150)).toBe("owned");
    expect(await tokens()).toBe(80);
    const owned = (await db.query("select item_id from owned_items where profile_id = $1", [P])).rows.map((r) => r.item_id);
    expect(owned).toEqual(["frame_gold"]);
    const ledger = (await db.query("select coalesce(sum(delta), 0)::int as s from wallet_ledger where profile_id = $1", [P])).rows[0].s;
    expect(ledger).toBe(80);
  });

  it("equips only owned items", async () => {
    const equip = async (slot: string, item: string | null) => (await db.query("select public.shop_equip($1, $2, $3) as ok", [P, slot, item])).rows[0].ok;
    expect(await equip("frame", "frame_chair")).toBe(false);
    expect(await equip("frame", "frame_gold")).toBe(true);
    expect((await db.query("select equipped_frame from wallets where profile_id = $1", [P])).rows[0].equipped_frame).toBe("frame_gold");
    expect(await equip("frame", null)).toBe(true);
    await expect(equip("hat", null)).rejects.toThrow(/slot/);
  });

  it("credits a paid order once, and never a cancelled one", async () => {
    const order = (
      await db.query("insert into shop_orders (profile_id, pack_id, tokens, price_fils, provider) values ($1, 'handful', 100, 990, 'test') returning id", [P])
    ).rows[0].id;
    const before = await tokens();
    const paid = async (id: string) => (await db.query("select public.shop_order_paid($1, 'ref-1') as ok", [id])).rows[0].ok;
    expect(await paid(order)).toBe(true);
    expect(await paid(order)).toBe(false);
    expect(await tokens()).toBe(before + 100);
    const cancelled = (
      await db.query("insert into shop_orders (profile_id, pack_id, tokens, price_fils, provider, status) values ($1, 'handful', 100, 990, 'test', 'cancelled') returning id", [P])
    ).rows[0].id;
    expect(await paid(cancelled)).toBe(false);
    expect(await tokens()).toBe(before + 100);
  });

  it("lets players read only their own wallet, items and orders, and change nothing", async () => {
    const mine = await as(db, P, () => db.query("select tokens from wallets"));
    expect(mine.rows).toHaveLength(1);
    const theirs = await as(db, OTHER, () => db.query("select * from wallets where profile_id = $1", [P]));
    expect(theirs.rows).toHaveLength(0);
    const orders = await as(db, OTHER, () => db.query("select * from shop_orders"));
    expect(orders.rows).toHaveLength(0);
    await expect(as(db, P, () => db.query("update wallets set tokens = 99999"))).rejects.toThrow(/permission denied/);
    await expect(as(db, P, () => db.query("insert into owned_items (profile_id, item_id) values ($1, 'theme_gold')", [P]))).rejects.toThrow(/permission denied/);
    await expect(as(db, P, () => db.query("insert into wallet_ledger (profile_id, delta, reason, ref) values ($1, 999, 'grant', 'hack')", [P]))).rejects.toThrow(/permission denied/);
    await expect(as(db, P, () => db.query("select public.wallet_grant($1, 999, 'grant', 'hack')", [P]))).rejects.toThrow(/permission denied/);
    await expect(as(db, P, () => db.query("select public.shop_buy($1, 'theme_gold', 1)", [P]))).rejects.toThrow(/permission denied/);
  });

  it("keeps orders for the accounts when a player deletes their data", async () => {
    await db.query("delete from auth.users where id = $1", [P]);
    expect((await db.query("select count(*)::int as n from wallets where profile_id = $1", [P])).rows[0].n).toBe(0);
    const orders = (await db.query("select profile_id from shop_orders")).rows;
    expect(orders.length).toBe(2);
    expect(orders.every((o) => o.profile_id === null)).toBe(true);
  });
});
