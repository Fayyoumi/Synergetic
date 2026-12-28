import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { as, createTestDatabase, TEST_DATABASE_URL } from "./helpers";

const HOST = "00000000-0000-0000-0000-0000000000f1";
const A = "00000000-0000-0000-0000-0000000000f2";
const B = "00000000-0000-0000-0000-0000000000f3";

describe.skipIf(!TEST_DATABASE_URL)("database: mafia choices stay secret", () => {
  let db: Client;
  let drop: () => Promise<void>;
  let game: string;
  let seatA: string;
  let seatB: string;

  beforeAll(async () => {
    ({ client: db, drop } = await createTestDatabase());
    for (const id of [HOST, A, B]) await db.query("insert into auth.users (id) values ($1)", [id]);
    const room = (await db.query("insert into rooms (code, host_profile_id, game) values ('6161', $1, 'mafia') returning id", [HOST])).rows[0].id;
    const seat = async (p: string, d: string) =>
      (await db.query("insert into room_players (room_id, profile_id, guest_device_id, display_name) values ($1,$2,$3,'x') returning id", [room, p, d])).rows[0].id;
    seatA = await seat(A, "da");
    seatB = await seat(B, "db");
    game = (await db.query("insert into games (room_id, type) values ($1, 'mafia') returning id", [room])).rows[0].id;
  }, 60_000);
  afterAll(async () => drop?.());

  it("stores one choice per player per phase", async () => {
    await db.query("insert into mafia_actions (game_id, round, phase, actor_id, target_id) values ($1, 1, 'night', $2, $3)", [game, seatA, seatB]);
    await db.query("insert into mafia_actions (game_id, round, phase, actor_id, target_id) values ($1, 1, 'day', $2, null)", [game, seatA]);
    await expect(db.query("insert into mafia_actions (game_id, round, phase, actor_id, target_id) values ($1, 1, 'night', $2, null)", [game, seatA])).rejects.toThrow(/duplicate/);
    await expect(db.query("insert into mafia_actions (game_id, round, phase, actor_id) values ($1, 1, 'dusk', $2)", [game, seatB])).rejects.toThrow(/check/);
  });

  it("players (even the one who chose, even the host) can't read or write choices", async () => {
    for (const who of [A, B, HOST]) {
      await expect(as(db, who, () => db.query("select * from mafia_actions"))).rejects.toThrow(/permission denied/);
      await expect(
        as(db, who, () => db.query("insert into mafia_actions (game_id, round, phase, actor_id) values ($1, 2, 'night', $2)", [game, seatB])),
      ).rejects.toThrow(/permission denied/);
    }
  });
});
