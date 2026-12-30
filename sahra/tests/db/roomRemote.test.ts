import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { as, createTestDatabase, failsAs, TEST_DATABASE_URL } from "./helpers";

const HOST = "00000000-0000-0000-0000-0000000000e1";
const R = "00000000-0000-0000-0000-0000000000e2";

describe.skipIf(!TEST_DATABASE_URL)("database: phone remote", () => {
  let db: Client;
  let drop: () => Promise<void>;
  let room: string;
  beforeAll(async () => {
    ({ client: db, drop } = await createTestDatabase());
    for (const id of [HOST, R]) await db.query("insert into auth.users (id) values ($1)", [id]);
    room = (await db.query("insert into rooms (code, host_profile_id) values ('6161', $1) returning id", [HOST])).rows[0].id;
  }, 60_000);
  afterAll(async () => drop?.());

  it("pairing codes are 32 hex characters and nobody can read or set the remote", async () => {
    await expect(db.query("update rooms set remote_token = 'abc' where id = $1", [room])).rejects.toThrow(/check/);
    await db.query("update rooms set remote_token = $2, remote_profile_id = $3 where id = $1", [room, "a".repeat(32), R]);
    await failsAs(db, HOST, "select remote_token from rooms");
    await failsAs(db, R, "select remote_profile_id from rooms");
    for (const who of [HOST, R]) {
      await as(db, who, () => db.query("update rooms set remote_profile_id = $1", [HOST]).catch(() => null));
    }
    expect((await db.query("select remote_profile_id from rooms where id = $1", [room])).rows[0].remote_profile_id).toBe(R);
  });

  it("deleting the remote's data unpairs it", async () => {
    await db.query("delete from auth.users where id = $1", [R]);
    expect((await db.query("select remote_profile_id from rooms where id = $1", [room])).rows[0].remote_profile_id).toBeNull();
  });
});
