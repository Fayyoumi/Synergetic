import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { createTestDatabase, failsAs, TEST_DATABASE_URL } from "./helpers";

const A = "00000000-0000-0000-0000-0000000000d1";
const B = "00000000-0000-0000-0000-0000000000d2";

describe.skipIf(!TEST_DATABASE_URL)("database: who's coming", () => {
  let db: Client;
  let drop: () => Promise<void>;
  let group: string;
  beforeAll(async () => {
    ({ client: db, drop } = await createTestDatabase());
    for (const id of [A, B]) await db.query("insert into auth.users (id) values ($1)", [id]);
    group = (await db.query("insert into groups (name, owner_id) values ('شلة', $1) returning id", [A])).rows[0].id;
    await db.query("select public.group_join($1, $2, 30)", [group, B]);
  }, 60_000);
  afterAll(async () => drop?.());

  it("one answer per member, from three choices, and players have no access", async () => {
    await db.query("insert into gathering_rsvps (group_id, profile_id, gathering_at, answer) values ($1, $2, now() + interval '1 day', 'going')", [group, B]);
    await expect(db.query("insert into gathering_rsvps (group_id, profile_id, gathering_at, answer) values ($1, $2, now(), 'maybe')", [group, B])).rejects.toThrow(/duplicate/);
    await expect(db.query("insert into gathering_rsvps (group_id, profile_id, gathering_at, answer) values ($1, $2, now(), 'yes')", [group, A])).rejects.toThrow(/check/);
    await failsAs(db, B, "select * from gathering_rsvps");
    await failsAs(db, B, `insert into gathering_rsvps (group_id, profile_id, gathering_at, answer) values ('${group}', '${A}', now(), 'no')`);
  });

  it("leaving the group takes your answer with you", async () => {
    await db.query("delete from group_members where group_id = $1 and profile_id = $2", [group, B]);
    expect((await db.query("select count(*)::int n from gathering_rsvps where group_id = $1", [group])).rows[0].n).toBe(0);
  });
});
