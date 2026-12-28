import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { as, createTestDatabase, TEST_DATABASE_URL } from "./helpers";

const HOST = "00000000-0000-0000-0000-0000000000c1";
const A = "00000000-0000-0000-0000-0000000000c2";

describe.skipIf(!TEST_DATABASE_URL)("database: do you know me?", () => {
  let db: Client;
  let drop: () => Promise<void>;
  let game: string;
  let seat: string;

  beforeAll(async () => {
    ({ client: db, drop } = await createTestDatabase());
    for (const id of [HOST, A]) await db.query("insert into auth.users (id) values ($1)", [id]);
    const room = (await db.query("insert into rooms (code, host_profile_id, game) values ('7171', $1, 'know_me') returning id", [HOST])).rows[0].id;
    seat = (await db.query("insert into room_players (room_id, profile_id, guest_device_id, display_name) values ($1,$2,'d','x') returning id", [room, A])).rows[0].id;
    game = (await db.query("insert into games (room_id, type) values ($1, 'know_me') returning id", [room])).rows[0].id;
  }, 60_000);
  afterAll(async () => drop?.());

  it("checks questions have 2 to 4 options and a proper id", async () => {
    await db.query("insert into knowme_questions (id, lang, text, options) values ('knowme-9001', 'ar', 'x', array['a','b'])");
    await expect(db.query("insert into knowme_questions (id, lang, text, options) values ('knowme-9002', 'ar', 'x', array['a'])")).rejects.toThrow(/check/);
    await expect(db.query("insert into knowme_questions (id, lang, text, options) values ('bad', 'ar', 'x', array['a','b'])")).rejects.toThrow(/check/);
    expect((await db.query("select status from knowme_questions where id = 'knowme-9001'")).rows[0].status).toBe("draft");
  });

  it("stores one pick per player per round", async () => {
    await db.query("insert into knowme_picks (game_id, round, seat_id, choice) values ($1, 0, $2, 1)", [game, seat]);
    await expect(db.query("insert into knowme_picks (game_id, round, seat_id, choice) values ($1, 0, $2, 2)", [game, seat])).rejects.toThrow(/duplicate/);
    await expect(db.query("insert into knowme_picks (game_id, round, seat_id, choice) values ($1, 1, $2, 4)", [game, seat])).rejects.toThrow(/check/);
  });

  it("players can't read picks or questions directly", async () => {
    for (const who of [A, HOST]) {
      await expect(as(db, who, () => db.query("select * from knowme_picks"))).rejects.toThrow(/permission denied/);
      await expect(as(db, who, () => db.query("select * from knowme_questions"))).rejects.toThrow(/permission denied/);
    }
  });
});
