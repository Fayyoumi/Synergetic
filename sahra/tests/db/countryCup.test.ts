import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { as, createTestDatabase, TEST_DATABASE_URL } from "./helpers";

const uid = (n: number) => `00000000-0000-0000-0000-0000000c${String(n).padStart(4, "0")}`;

describe.skipIf(!TEST_DATABASE_URL)("database: country cup", () => {
  let db: Client;
  let drop: () => Promise<void>;
  let game: string;

  beforeAll(async () => {
    ({ client: db, drop } = await createTestDatabase());
    await db.query("insert into auth.users (id) values ($1)", [uid(9999)]);
    game = (await db.query("insert into games (type, profile_id) values ('trivia_classic', $1) returning id", [uid(9999)])).rows[0].id;
  }, 60_000);
  afterAll(async () => drop?.());

  const player = async (n: number, country: string | null) => {
    await db.query("insert into auth.users (id) values ($1) on conflict do nothing", [uid(n)]);
    if (country) await db.query("update profiles set country = $2 where id = $1", [uid(n), country]);
    return uid(n);
  };
  const score = (id: string, xp: number, at = "now()") =>
    db.query(`insert into scores (game_id, profile_id, points, xp, created_at) values ($1, $2, $3, $4, ${at})`, [game, id, xp * 10, xp]);
  const cup = async () =>
    Object.fromEntries((await db.query("select * from public.country_cup(public.league_week(now()))")).rows.map((r) => [r.country, [r.players, r.xp]]));

  it("players set their own country; only Arab League codes", async () => {
    const a = await player(1, null);
    const row = await as(db, a, async () => {
      await db.query("update profiles set country = 'JO' where id = $1", [a]);
      return (await db.query("select country, country_changed_at from profiles where id = $1", [a])).rows[0];
    });
    expect(row.country).toBe("JO");
    expect(row.country_changed_at).not.toBeNull();
    await expect(db.query("update profiles set country = 'FR' where id = $1", [a])).rejects.toThrow(/check/);
  });

  it("a change within 30 days is refused; the timestamp can't be forged", async () => {
    const a = uid(1);
    await db.query("update profiles set country = 'JO' where id = $1", [a]); // first pick: free
    await expect(as(db, a, () => db.query("update profiles set country = 'PS' where id = $1", [a]))).rejects.toThrow(/country_locked/);
    await expect(as(db, a, () => db.query("update profiles set country_changed_at = now() - interval '1 year' where id = $1", [a]))).rejects.toThrow(/permission denied/);
    // Other edits keep the lock.
    await db.query("update profiles set display_name = 'x' where id = $1", [a]);
    await expect(db.query("update profiles set country = 'PS' where id = $1", [a])).rejects.toThrow(/country_locked/);
    await db.query("update profiles set country_changed_at = now() - interval '31 days' where id = $1", [a]);
    await db.query("update profiles set country = 'PS' where id = $1", [a]);
    expect((await db.query("select country from profiles where id = $1", [a])).rows[0].country).toBe("PS");
  });

  it("sums this week's XP per country over active players only", async () => {
    const [b, c, d, e] = [await player(2, "JO"), await player(3, "JO"), await player(4, "SA"), await player(5, null)];
    await score(uid(1), 30); // PS
    await score(b, 50);
    await score(b, 10);
    await score(c, 0); // played but no XP: not active
    await score(d, 70, "now() - interval '8 days'"); // last week
    await score(e, 100); // no country
    expect(await cup()).toEqual({ PS: [1, 30], JO: [1, 60] });
    void c;
  });

  it("clients can't run it", async () => {
    await expect(as(db, uid(1), () => db.query("select * from public.country_cup(current_date)"))).rejects.toThrow(/permission denied/);
  });
});
