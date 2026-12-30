import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { createTestDatabase, failsAs, TEST_DATABASE_URL } from "./helpers";

const HOST = "00000000-0000-0000-0000-0000000000f1";
const A = "00000000-0000-0000-0000-0000000000f2";

describe.skipIf(!TEST_DATABASE_URL)("database: night feedback", () => {
  let db: Client;
  let drop: () => Promise<void>;
  let room: string;
  beforeAll(async () => {
    ({ client: db, drop } = await createTestDatabase());
    for (const id of [HOST, A]) await db.query("insert into auth.users (id) values ($1)", [id]);
    room = (await db.query("insert into rooms (code, host_profile_id) values ('5151', $1) returning id", [HOST])).rows[0].id;
  }, 60_000);
  afterAll(async () => drop?.());

  it("one rating per person per room, from three faces, with an optional short comment", async () => {
    await db.query("insert into night_feedback (room_id, profile_id, rating, comment) values ($1, $2, 'great', 'حلوة')", [room, A]);
    await expect(db.query("insert into night_feedback (room_id, profile_id, rating) values ($1, $2, 'ok')", [room, A])).rejects.toThrow(/duplicate/);
    await expect(db.query("insert into night_feedback (room_id, profile_id, rating) values ($1, $2, 'wow')", [room, HOST])).rejects.toThrow(/check/);
    await expect(db.query("insert into night_feedback (room_id, profile_id, rating, comment) values ($1, $2, 'ok', $3)", [room, HOST, "x".repeat(281)])).rejects.toThrow(/check/);
  });

  it("players can't read or write feedback, and deleting your data removes yours", async () => {
    await failsAs(db, A, "select * from night_feedback");
    await failsAs(db, A, `insert into night_feedback (room_id, profile_id, rating) values ('${room}', '${A}', 'meh')`);
    await db.query("delete from auth.users where id = $1", [A]);
    expect((await db.query("select count(*)::int as n from night_feedback where room_id = $1", [room])).rows[0].n).toBe(0);
  });
});
