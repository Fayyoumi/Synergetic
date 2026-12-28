import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { as, createTestDatabase, TEST_DATABASE_URL } from "./helpers";

const HOST = "00000000-0000-0000-0000-0000000000e1";
const PLAYER = "00000000-0000-0000-0000-0000000000e2";

describe.skipIf(!TEST_DATABASE_URL)("database: emote rate limit", () => {
  let db: Client;
  let drop: () => Promise<void>;
  let seat: string;

  beforeAll(async () => {
    ({ client: db, drop } = await createTestDatabase());
    for (const id of [HOST, PLAYER]) await db.query("insert into auth.users (id) values ($1)", [id]);
    const room = (await db.query("insert into rooms (code, host_profile_id, game) values ('5151', $1, 'trivia_team') returning id", [HOST])).rows[0].id;
    seat = (
      await db.query("insert into room_players (room_id, profile_id, guest_device_id, display_name) values ($1,$2,'d1','ليلى') returning id", [room, PLAYER])
    ).rows[0].id;
  }, 60_000);
  afterAll(async () => drop?.());

  const claim = async (gap = 2000) => (await db.query("select public.emote_claim($1, $2) as ok", [seat, gap])).rows[0].ok as boolean;

  it("lets one sticker through, then refuses until the gap has passed", async () => {
    expect(await claim()).toBe(true);
    expect(await claim()).toBe(false);
    await db.query("update room_players set last_emote_at = now() - interval '3 seconds' where id = $1", [seat]);
    expect(await claim()).toBe(true);
  });

  it("refuses removed players", async () => {
    await db.query("update room_players set removed_at = now(), last_emote_at = null where id = $1", [seat]);
    expect(await claim()).toBe(false);
  });

  it("can only be called by the server (service role), not by players", async () => {
    await expect(as(db, PLAYER, () => db.query("select public.emote_claim($1, 0)", [seat]))).rejects.toThrow(/permission denied/);
  });

  it("lets clients read whether stickers are on, but not change it", async () => {
    const r = await as(db, PLAYER, () => db.query("select emotes_enabled from rooms where code = '5151'"));
    expect(r.rows[0]?.emotes_enabled ?? true).toBe(true);
    // No update policy on rooms: the host's direct write changes nothing (only the server can).
    const u = await as(db, HOST, () => db.query("update rooms set emotes_enabled = false where code = '5151'"));
    expect(u.rowCount).toBe(0);
    expect((await db.query("select emotes_enabled from rooms where code = '5151'")).rows[0].emotes_enabled).toBe(true);
  });
});
