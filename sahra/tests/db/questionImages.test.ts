import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { as, createTestDatabase, TEST_DATABASE_URL } from "./helpers";

const IMG = "0b6d2c1e-6a43-4a43-9a1e-3f1f6f2f9a10.webp";
const P = "00000000-0000-0000-0000-0000000000e1";

describe.skipIf(!TEST_DATABASE_URL)("database: picture questions", () => {
  let db: Client;
  let drop: () => Promise<void>;
  beforeAll(async () => {
    ({ client: db, drop } = await createTestDatabase());
    await db.query("insert into auth.users (id) values ($1)", [P]);
  }, 60_000);
  afterAll(async () => drop?.());

  const q = (id: string, category: string, status: string, image: string | null = null, credit: string | null = null) =>
    db.query(
      "insert into questions (id, lang, category, difficulty, question, options, answer_index, source_url, status, image_path, image_credit) values ($1, 'ar', $2, 'easy', '?', array['a','b','c','d'], 0, 'https://example.org', $3, $4, $5)",
      [id, category, status, image, credit],
    );

  it("an approved picture question has its image and credit; drafts may wait", async () => {
    await q("flags-9001", "flags", "draft");
    await expect(q("flags-9002", "flags", "approved")).rejects.toThrow(/questions_image_approved/);
    await expect(q("flags-9003", "flags", "approved", IMG)).rejects.toThrow(/questions_image_approved/);
    await q("flags-9004", "flags", "approved", IMG, "Photo: the admin");
    await expect(db.query("update questions set image_path = null where id = 'flags-9004'")).rejects.toThrow(/questions_image_approved/);
    // Any category may carry a picture, with its credit.
    await expect(q("geo-9005", "geo", "approved", IMG)).rejects.toThrow(/questions_image_approved/);
    await q("geo-9006", "geo", "approved", IMG, "Photo: the admin");
  });

  it("only random WebP names are stored, and players still can't read questions", async () => {
    await expect(q("flags-9007", "flags", "draft", "../../etc/passwd")).rejects.toThrow(/check/);
    const seen = await as(db, P, () => db.query("select image_path from questions"));
    expect(seen.rows).toHaveLength(0);
  });
});
