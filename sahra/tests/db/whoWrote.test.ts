import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { as, createTestDatabase, TEST_DATABASE_URL } from "./helpers";

const HOST = "00000000-0000-0000-0000-0000000000e1";
const A = "00000000-0000-0000-0000-0000000000e2";

describe.skipIf(!TEST_DATABASE_URL)("database: who wrote it?", () => {
  let db: Client;
  let drop: () => Promise<void>;
  let game: string;
  let seat: string;

  beforeAll(async () => {
    ({ client: db, drop } = await createTestDatabase());
    for (const id of [HOST, A]) await db.query("insert into auth.users (id) values ($1)", [id]);
    const room = (await db.query("insert into rooms (code, host_profile_id, game) values ('7373', $1, 'who_wrote') returning id", [HOST])).rows[0].id;
    seat = (await db.query("insert into room_players (room_id, profile_id, guest_device_id, display_name) values ($1,$2,'d','x') returning id", [room, A])).rows[0].id;
    game = (await db.query("insert into games (room_id, type) values ($1, 'who_wrote') returning id", [room])).rows[0].id;
  }, 60_000);
  afterAll(async () => drop?.());

  it("stores one answer per player per prompt and one guess per player per card", async () => {
    await db.query("insert into who_wrote_entries (game_id, round, seat_id, text) values ($1, 0, $2, 'منسف')", [game, seat]);
    await expect(db.query("insert into who_wrote_entries (game_id, round, seat_id, text) values ($1, 0, $2, 'كبسة')", [game, seat])).rejects.toThrow(/duplicate/);
    await expect(db.query("insert into who_wrote_entries (game_id, round, seat_id, text) values ($1, 1, $2, $3)", [game, seat, "x".repeat(81)])).rejects.toThrow(/check/);
    await db.query("insert into who_wrote_guesses (game_id, stage, seat_id, target) values ($1, 2, $2, $2)", [game, seat]);
    await expect(db.query("insert into who_wrote_guesses (game_id, stage, seat_id, target) values ($1, 2, $2, $2)", [game, seat])).rejects.toThrow(/duplicate/);
  });

  it("players can't read answers or guesses", async () => {
    for (const who of [A, HOST]) {
      for (const t of ["who_wrote_entries", "who_wrote_guesses"]) {
        await expect(as(db, who, () => db.query(`select * from ${t}`))).rejects.toThrow(/permission denied/);
      }
    }
  });
});
