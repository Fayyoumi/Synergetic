import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { as, createTestDatabase, TEST_DATABASE_URL } from "./helpers";

const HOST = "00000000-0000-0000-0000-0000000000d1";
const A = "00000000-0000-0000-0000-0000000000d2";

describe.skipIf(!TEST_DATABASE_URL)("database: true or made up?", () => {
  let db: Client;
  let drop: () => Promise<void>;
  let game: string;
  let seat: string;

  beforeAll(async () => {
    ({ client: db, drop } = await createTestDatabase());
    for (const id of [HOST, A]) await db.query("insert into auth.users (id) values ($1)", [id]);
    const room = (await db.query("insert into rooms (code, host_profile_id, game) values ('7272', $1, 'bluff') returning id", [HOST])).rows[0].id;
    seat = (await db.query("insert into room_players (room_id, profile_id, guest_device_id, display_name) values ($1,$2,'d','x') returning id", [room, A])).rows[0].id;
    game = (await db.query("insert into games (room_id, type) values ($1, 'bluff') returning id", [room])).rows[0].id;
  }, 60_000);
  afterAll(async () => drop?.());

  const fact = (id: string, text: string, status = "draft", source: string | null = null) =>
    db.query("insert into bluff_facts (id, lang, text, answer, decoys, status, source_url) values ($1, 'ar', $2, 'x', array['a','b'], $3, $4)", [id, text, status, source]);

  it("facts need a blank, and an approved fact needs a source", async () => {
    await fact("bluff-9001", "عنده ____ قلوب");
    await expect(fact("bluff-9002", "no blank")).rejects.toThrow(/check/);
    await expect(fact("bluff-9003", "a ____", "approved")).rejects.toThrow(/bluff_approved_needs_source/);
    await fact("bluff-9004", "a ____", "approved", "https://example.org/fact");
    await expect(db.query("update bluff_facts set source_url = null where id = 'bluff-9004'")).rejects.toThrow(/bluff_approved_needs_source/);
  });

  it("stores one fake and one pick per player per round", async () => {
    await db.query("insert into bluff_entries (game_id, round, seat_id, text) values ($1, 0, $2, 'خمس')", [game, seat]);
    await expect(db.query("insert into bluff_entries (game_id, round, seat_id, text) values ($1, 0, $2, 'ست')", [game, seat])).rejects.toThrow(/duplicate/);
    await expect(db.query("insert into bluff_entries (game_id, round, seat_id, text) values ($1, 1, $2, $3)", [game, seat, "x".repeat(41)])).rejects.toThrow(/check/);
    await db.query("insert into bluff_picks (game_id, round, seat_id, choice) values ($1, 0, $2, 2)", [game, seat]);
    await expect(db.query("insert into bluff_picks (game_id, round, seat_id, choice) values ($1, 0, $2, 1)", [game, seat])).rejects.toThrow(/duplicate/);
  });

  it("players can't read facts (the answer), fakes or picks", async () => {
    for (const who of [A, HOST]) {
      for (const t of ["bluff_facts", "bluff_entries", "bluff_picks"]) {
        await expect(as(db, who, () => db.query(`select * from ${t}`))).rejects.toThrow(/permission denied/);
      }
    }
  });
});
