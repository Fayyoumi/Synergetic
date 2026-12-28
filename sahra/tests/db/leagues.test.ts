import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { as, createTestDatabase, TEST_DATABASE_URL } from "./helpers";

const uid = (n: number) => `00000000-0000-0000-0000-0000000a${String(n).padStart(4, "0")}`;

describe.skipIf(!TEST_DATABASE_URL)("database: weekly leagues", () => {
  let db: Client;
  let drop: () => Promise<void>;
  let game: string;

  beforeAll(async () => {
    ({ client: db, drop } = await createTestDatabase());
    await db.query("insert into auth.users (id) values ($1)", [uid(9999)]);
    game = (await db.query("insert into games (type, profile_id) values ('trivia_classic', $1) returning id", [uid(9999)])).rows[0].id;
  }, 60_000);
  afterAll(async () => drop?.());

  const player = async (n: number, birthYear: number | null = 1990) => {
    await db.query("insert into auth.users (id) values ($1) on conflict do nothing", [uid(n)]);
    await db.query("update profiles set birth_year = $2, display_name = $3 where id = $1", [uid(n), birthYear, `p${n}`]);
    return uid(n);
  };
  const score = (id: string, xp: number, at = "now()") =>
    db.query(`insert into scores (game_id, profile_id, points, xp, created_at) values ($1, $2, $3, $4, ${at})`, [game, id, xp * 10, xp]);
  const groupOf = async (id: string) =>
    (await db.query("select group_id from league_members where profile_id = $1 and week_start = public.league_week(now())", [id])).rows[0]?.group_id as string | undefined;

  it("weeks start on Friday, Amman time", async () => {
    const r = await db.query(`select public.league_week('2026-12-31 20:59:00+00') a, public.league_week('2026-12-31 21:00:00+00') b`);
    expect(r.rows[0].a.toISOString().slice(0, 10)).toBe("2026-12-25");
    expect(r.rows[0].b.toISOString().slice(0, 10)).toBe("2027-01-01");
  });

  it("a game with XP puts an adult in this week's Bronze group", async () => {
    const a = await player(1);
    expect(await groupOf(a)).toBeUndefined();
    await score(a, 40);
    const g = await groupOf(a);
    expect(g).toBeDefined();
    expect((await db.query("select tier from league_groups where id = $1", [g])).rows[0].tier).toBe(1);
    await score(a, 10);
    expect(await groupOf(a)).toBe(g); // still one membership
    const s = await db.query("select * from public.league_standings($1)", [g]);
    expect(s.rows[0]).toMatchObject({ display_name: "p1", xp: 50 });
  });

  it("under-18s and players with no birth year never join; zero XP doesn't join", async () => {
    const kid = await player(2, new Date().getFullYear() - 12);
    const unknown = await player(3, null);
    const zero = await player(4);
    await score(kid, 30);
    await score(unknown, 30);
    await score(zero, 0);
    for (const p of [kid, unknown, zero]) expect(await groupOf(p)).toBeUndefined();
  });

  it("fills groups up to 30, then opens another", async () => {
    for (let i = 10; i < 40; i++) await score(await player(i), 5);
    const counts = await db.query(
      "select count(*)::int n from league_members m join league_groups g on g.id = m.group_id where g.week_start = public.league_week(now()) and g.tier = 1 group by g.id order by min(g.created_at)",
    );
    expect(counts.rows.map((r) => r.n)).toEqual([30, 1]);
  });

  it("resolves last week on Friday: top up, bottom down, once only", async () => {
    // A finished week, in Silver: 9 players with XP 90, 80 … 10.
    const last = (await db.query("select public.league_week(now()) - 7 w")).rows[0].w;
    const g = (await db.query("insert into league_groups (week_start, tier) values ($1, 2) returning id", [last])).rows[0].id;
    const ids: string[] = [];
    for (let i = 0; i < 9; i++) {
      const p = await player(100 + i);
      ids.push(p);
      await db.query("insert into league_players (profile_id, tier) values ($1, 2) on conflict (profile_id) do update set tier = 2", [p]);
      await db.query("insert into league_members (group_id, profile_id, week_start) values ($1, $2, $3)", [g, p, last]);
      await db.query("insert into scores (game_id, profile_id, points, xp, created_at) values ($1, $2, 0, $3, public.league_week_start_at($4) + interval '1 day')", [
        game,
        p,
        90 - i * 10,
        last,
      ]);
    }
    expect((await db.query("select public.league_resolve() n")).rows[0].n).toBeGreaterThanOrEqual(1);
    const rows = (await db.query("select m.profile_id, m.final_rank, m.final_xp, m.result, p.tier from league_members m join league_players p using (profile_id) where group_id = $1 order by final_rank", [g])).rows;
    // 9 players: 3 up, 3 down.
    expect(rows.map((r) => r.result)).toEqual(["up", "up", "up", "stay", "stay", "stay", "down", "down", "down"]);
    expect(rows.map((r) => r.tier)).toEqual([3, 3, 3, 2, 2, 2, 1, 1, 1]);
    expect(rows[0]).toMatchObject({ final_rank: 1, final_xp: 90 });
    // Running it again changes nothing.
    expect((await db.query("select public.league_resolve() n")).rows[0].n).toBe(0);
    expect((await db.query("select tier from league_players where profile_id = $1", [ids[0]])).rows[0].tier).toBe(3);
    // This week the winner starts in Gold.
    await score(ids[0], 20);
    const now = await groupOf(ids[0]);
    expect((await db.query("select tier from league_groups where id = $1", [now])).rows[0].tier).toBe(3);
  });

  it("players can't read or change league tables, or call the functions", async () => {
    const a = uid(1);
    for (const t of ["league_players", "league_groups", "league_members"]) {
      await expect(as(db, a, () => db.query(`select * from ${t}`))).rejects.toThrow(/permission denied/);
    }
    await expect(as(db, a, () => db.query("select public.league_enter($1)", [a]))).rejects.toThrow(/permission denied/);
    await expect(as(db, a, () => db.query("select public.league_resolve()"))).rejects.toThrow(/permission denied/);
  });

  it("deleting a player removes them from leagues", async () => {
    const p = await player(200);
    await score(p, 10);
    expect(await groupOf(p)).toBeDefined();
    await db.query("delete from auth.users where id = $1", [p]);
    expect((await db.query("select count(*)::int n from league_members where profile_id = $1", [p])).rows[0].n).toBe(0);
  });
});
