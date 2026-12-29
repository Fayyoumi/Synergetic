import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { as, createTestDatabase, TEST_DATABASE_URL } from "./helpers";

const P = "00000000-0000-0000-0000-0000000005f1";

describe.skipIf(!TEST_DATABASE_URL)("database: streak freezes", () => {
  let db: Client;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    ({ client: db, drop } = await createTestDatabase());
    await db.query("insert into auth.users (id) values ($1)", [P]);
  }, 60_000);
  afterAll(async () => drop?.());

  const wallet = async () => (await db.query("select tokens, streak_freezes from wallets where profile_id = $1", [P])).rows[0];
  const buy = async () => (await db.query("select public.shop_buy_freeze($1, 50, 2) as r", [P])).rows[0].r as string;
  const newGame = async () => (await db.query("insert into games (type, profile_id) values ('trivia_classic', $1) returning id", [P])).rows[0].id as string;

  it("buys freezes with tokens, up to the limit, and logs each purchase", async () => {
    expect(await buy()).toBe("poor");
    await db.query("select public.wallet_grant($1, 120, 'grant', 'test')", [P]);
    expect(await buy()).toBe("ok");
    expect(await buy()).toBe("ok");
    expect(await buy()).toBe("full");
    expect(await wallet()).toEqual({ tokens: 20, streak_freezes: 2 });
    expect(Number((await db.query("select count(*) n from wallet_ledger where profile_id = $1 and ref like 'streak_freeze:%'", [P])).rows[0].n)).toBe(2);
  });

  it("solo_finish takes the freezes it used, and resets the streak if they're gone", async () => {
    const fin = (g: string, current: number, used: number) =>
      db.query("select solo_finish($1, 0, '{}', 100, 10, array[]::text[], $2, $2, '2026-11-20', $3) as ok", [g, current, used]);
    await fin(await newGame(), 9, 2);
    expect((await wallet()).streak_freezes).toBe(0);
    expect((await db.query("select current_streak from profiles where id = $1", [P])).rows[0].current_streak).toBe(9);
    // A second game that thinks it can use a freeze the wallet no longer has: the streak resets.
    await fin(await newGame(), 12, 1);
    expect((await wallet()).streak_freezes).toBe(0);
    expect((await db.query("select current_streak, longest_streak from profiles where id = $1", [P])).rows[0]).toEqual({ current_streak: 1, longest_streak: 9 });
  });

  it("players can read their freezes but not buy or change them directly", async () => {
    expect((await as(db, P, () => db.query("select streak_freezes from wallets"))).rows).toEqual([{ streak_freezes: 0 }]);
    await expect(as(db, P, () => db.query("select public.shop_buy_freeze($1, 1, 2)", [P]))).rejects.toThrow(/permission denied/);
    await expect(as(db, P, () => db.query("update wallets set streak_freezes = 2"))).rejects.toThrow(/permission denied/);
  });
});
