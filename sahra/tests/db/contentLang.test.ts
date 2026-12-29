import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { as, createTestDatabase, TEST_DATABASE_URL } from "./helpers";

describe.skipIf(!TEST_DATABASE_URL)("database: English content and room language", () => {
  let db: Client;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    ({ client: db, drop } = await createTestDatabase());
  }, 60_000);
  afterAll(async () => drop?.());

  it("content tables take English ids like knowme-0001-en and nothing else", async () => {
    await db.query("insert into knowme_questions (id, lang, text, options, status) values ('knowme-0901-en', 'en', 'Tea or coffee?', '{Tea,Coffee}', 'draft')");
    await db.query("insert into bluff_facts (id, lang, text, answer, decoys, status) values ('bluff-0901-en', 'en', 'A ____ fact.', 'true', '{x,y}', 'draft')");
    await db.query("insert into name_lists (id, lang, title, seconds, items, status) values ('list-0901-en', 'en', 'A list', 30, '[{\"name\":\"a\",\"aliases\":[]},{\"name\":\"b\",\"aliases\":[]},{\"name\":\"c\",\"aliases\":[]}]', 'draft')");
    await expect(db.query("insert into knowme_questions (id, lang, text, options, status) values ('knowme-0902-fr', 'en', 'x', '{a,b}', 'draft')")).rejects.toThrow(/knowme_questions_id_check/);
  });

  it("rooms default to Arabic, accept English only, and clients can't read or change content", async () => {
    await db.query("insert into auth.users (id) values ('00000000-0000-0000-0000-00000000e001')");
    const r = await db.query("insert into rooms (code, host_profile_id) values ('4321', '00000000-0000-0000-0000-00000000e001') returning locale");
    expect(r.rows[0].locale).toBe("ar");
    await expect(db.query("insert into rooms (code, locale) values ('4322', 'fr')")).rejects.toThrow(/rooms_locale_check/);
    await as(db, "00000000-0000-0000-0000-00000000e001", async () => {
      await expect(db.query("select id from knowme_questions")).rejects.toThrow(/permission denied/);
    });
  });
});
