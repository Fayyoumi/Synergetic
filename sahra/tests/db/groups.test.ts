import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { as, createTestDatabase, failsAs, TEST_DATABASE_URL } from "./helpers";

const uid = (n: number) => `00000000-0000-0000-0000-0000000f${String(n).padStart(4, "0")}`;

describe.skipIf(!TEST_DATABASE_URL)("database: groups", () => {
  let db: Client;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    ({ client: db, drop } = await createTestDatabase());
    for (let n = 1; n <= 5; n++) await db.query("insert into auth.users (id) values ($1)", [uid(n)]);
  }, 60_000);
  afterAll(async () => drop?.());

  const group = async (owner: string) =>
    (await db.query("insert into groups (name, owner_id) values ('الجماعة', $1) returning id, invite_token", [owner])).rows[0] as { id: string; invite_token: string };
  const join = async (g: string, p: string, max = 30) => (await db.query("select public.group_join($1, $2, $3) r", [g, p, max])).rows[0].r;

  it("gives every group an invite token and makes the owner a member", async () => {
    const g = await group(uid(1));
    expect(g.invite_token).toMatch(/^[0-9a-f]{32}$/);
    const { rows } = await db.query("select profile_id, role from group_members where group_id = $1", [g.id]);
    expect(rows).toEqual([{ profile_id: uid(1), role: "owner" }]);
  });

  it("joins once, never past the cap", async () => {
    const g = await group(uid(1));
    expect(await join(g.id, uid(2), 3)).toBe("ok");
    expect(await join(g.id, uid(2), 3)).toBe("member");
    expect(await join(g.id, uid(3), 3)).toBe("ok");
    expect(await join(g.id, uid(4), 3)).toBe("full");
    expect(await join("00000000-0000-0000-0000-000000000000", uid(4))).toBe("not_found");
  });

  it("hands the group to the longest-standing member when the owner leaves, and removes it when empty", async () => {
    const g = await group(uid(1));
    await join(g.id, uid(2));
    await join(g.id, uid(3));
    await db.query("delete from group_members where group_id = $1 and profile_id = $2", [g.id, uid(1)]);
    expect((await db.query("select owner_id from groups where id = $1", [g.id])).rows[0].owner_id).toBe(uid(2));
    expect((await db.query("select role from group_members where group_id = $1 and profile_id = $2", [g.id, uid(2)])).rows[0].role).toBe("owner");
    await db.query("delete from group_members where group_id = $1", [g.id]);
    expect((await db.query("select count(*)::int n from groups where id = $1", [g.id])).rows[0].n).toBe(0);
  });

  it("a deleted account's groups pass to the next member", async () => {
    await db.query("insert into auth.users (id) values ($1)", [uid(9)]);
    const g = await group(uid(9));
    await join(g.id, uid(5));
    await db.query("delete from auth.users where id = $1", [uid(9)]);
    expect((await db.query("select owner_id from groups where id = $1", [g.id])).rows[0].owner_id).toBe(uid(5));
  });

  it("members read their groups but not the invite token; nobody writes from the client", async () => {
    const g = await group(uid(4));
    await as(db, uid(4), async () => {
      expect((await db.query("select name from groups where id = $1", [g.id])).rows).toHaveLength(1);
    });
    await as(db, uid(3), async () => {
      expect((await db.query("select name from groups where id = $1", [g.id])).rows).toHaveLength(0);
    });
    await failsAs(db, uid(4), "select invite_token from groups");
    await failsAs(db, uid(4), "insert into groups (name, owner_id) values ('x', auth.uid())");
    await failsAs(db, uid(4), `update groups set name = 'y' where id = '${g.id}'`);
    await failsAs(db, uid(3), `insert into group_members (group_id, profile_id) values ('${g.id}', auth.uid())`);
    await failsAs(db, uid(4), `delete from group_members where group_id = '${g.id}'`);
    await failsAs(db, uid(4), `select public.group_join('${g.id}', auth.uid(), 30)`);
  });

  it("early secret answers: no client access, gone when the member leaves or after 30 days", async () => {
    await db.query("insert into prompts (id, lang, text, status) values ('prompt-0001', 'ar', 'p', 'approved') on conflict do nothing");
    const g = await group(uid(1));
    await join(g.id, uid(2));
    const add = (p: string, after = "now() + interval '30 days'") =>
      db.query(`insert into group_prompt_answers (group_id, profile_id, prompt_id, answer_text, delete_after) values ($1, $2, 'prompt-0001', 'سر', ${after})`, [g.id, p]);
    await add(uid(1));
    await add(uid(2));
    await failsAs(db, uid(2), "select * from group_prompt_answers");
    await failsAs(db, uid(2), `insert into group_prompt_answers (group_id, profile_id, prompt_id, answer_text) values ('${g.id}', auth.uid(), 'prompt-0001', 'x')`);
    await db.query("delete from group_members where group_id = $1 and profile_id = $2", [g.id, uid(2)]);
    const left = async () => (await db.query("select profile_id from group_prompt_answers where group_id = $1", [g.id])).rows.map((r) => r.profile_id);
    expect(await left()).toEqual([uid(1)]);
    await db.query("update group_prompt_answers set delete_after = now() - interval '1 minute' where group_id = $1", [g.id]);
    expect((await db.query("select public.purge_expired_prompt_answers() n")).rows[0].n).toBeGreaterThanOrEqual(1);
    expect(await left()).toEqual([]);
  });

  it("leaving the group takes your kept secrets out of its memories", async () => {
    await db.query("insert into prompts (id, lang, text, status) values ('prompt-0001', 'ar', 'p', 'approved') on conflict do nothing");
    const g = await group(uid(1));
    await join(g.id, uid(3));
    const room = (await db.query("insert into rooms (code, host_profile_id, group_id) values ('4321', $1, $2) returning id", [uid(1), g.id])).rows[0].id;
    const seat = (await db.query("insert into room_players (room_id, profile_id, display_name) values ($1, $2, 'Sami') returning id", [room, uid(3)])).rows[0].id;
    const a = (await db.query("insert into prompt_answers (room_id, room_player_id, prompt_id, answer_text, saved_by_group) values ($1, $2, 'prompt-0001', 'سر', true) returning id", [room, seat])).rows[0].id;
    // Players can't flip it themselves (RLS: no row is visible to update).
    await as(db, uid(3), () => db.query(`update prompt_answers set saved_by_group = false where id = '${a}'`));
    expect((await db.query("select saved_by_group from prompt_answers where id = $1", [a])).rows[0].saved_by_group).toBe(true);
    await db.query("delete from group_members where group_id = $1 and profile_id = $2", [g.id, uid(3)]);
    expect((await db.query("select saved_by_group from prompt_answers where id = $1", [a])).rows[0].saved_by_group).toBe(false);
  });
});
