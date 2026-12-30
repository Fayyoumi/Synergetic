import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { ensureAdmin } from "../../lib/admin/ensureAdmin";
import { QUESTION_HEADERS } from "../../lib/admin/questionSheet";
import { SHEETS } from "../../lib/admin/contentSheets";
import { readXlsx, sheetByName, sheetRecords, writeXlsx } from "../../lib/admin/xlsx";

/** Content admin and pilot dashboard, against a live Supabase. */

test.skip(() => test.info().project.name !== "host-720p", "admin is a desktop page; run once");

const env = Object.fromEntries(
  readFileSync(path.join(__dirname, "../../.env.local"), "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const service = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

/** Creates (or reuses) an admin and signs this page in with a one-time link, like `npm run admin:make`. */
async function signInAsAdmin(page: Page, email: string) {
  const { tokenHash } = await ensureAdmin(service(), email);
  await page.goto(`/auth/callback?token_hash=${tokenHash}&type=magiclink&next=/admin`);
  await page.waitForURL((u) => u.pathname.endsWith("/admin"));
  await expect(page.getByTestId("admin-tab-content")).toBeVisible();
}

test("guests can't use the admin", async ({ page }) => {
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "دخول الإدارة" })).toBeVisible();
  const r = await page.request.get("/api/admin/content?type=questions");
  expect([401, 403]).toContain(r.status());
});

test("an admin approves drafts, uploads content and resolves reports", async ({ page, browser }) => {
  // A player reports a question first.
  const player = await (await browser.newContext()).newPage();
  await player.goto("/play/trivia");
  await player.getByRole("button", { name: "يلا نبدأ!" }).click();
  const reported = (await player.getByTestId("question-text").textContent())!.trim();
  await player.getByRole("button", { name: "بلّغ عن السؤال" }).click();
  await player.getByRole("button", { name: "بلّغ", exact: true }).click();
  await expect(player.getByRole("status")).toContainText("شكراً");

  // A draft trait of the test's own, so the test never depends on what earlier runs left.
  const id = "trait-0980";
  await service().from("traits").upsert({ id, lang: "ar", text: "بيحب التجارب", mood_min: "family", banned: false, status: "draft" });
  await signInAsAdmin(page, "content-admin@example.com");
  await expect(page.getByTestId("admin-rows")).toBeVisible();

  // Approve a draft "who among us" trait.
  await page.getByTestId("admin-type-traits").click();
  await page.getByTestId(`approve-${id}`).click();
  await expect(page.getByTestId(`row-${id}`)).toHaveCount(0);
  await page.getByTestId("admin-status-approved").click();
  await expect(page.getByTestId(`row-${id}`)).toBeVisible();

  // A draft question can't be approved without a source.
  await page.getByTestId("admin-type-questions").click();
  await page.getByTestId("admin-status-draft").click();
  await page.getByTestId("admin-tab-upload").click();
  await page.getByTestId("upload-format").selectOption("json");
  await page.getByTestId("upload-text").fill(
    JSON.stringify([
      { id: "sci-0901", lang: "ar", category: "sci", difficulty: "easy", country_tags: [], question: "كم رجل للعنكبوت؟", options: ["٦", "٨", "١٠", "٤"], answer_index: 1, status: "draft" },
      { id: "bad", lang: "ar" },
    ]),
  );
  await page.getByTestId("upload-submit").click();
  await expect(page.getByTestId("upload-result")).toContainText("انرفع ١ صف");
  await expect(page.getByTestId("upload-result")).toContainText("١ صف فيه مشكلة");

  await page.getByTestId("admin-tab-content").click();
  await page.getByTestId("admin-type-questions").click();
  await page.getByTestId("approve-sci-0901").click();
  await expect(page.getByRole("alert").filter({ hasText: "بحاجة لمصدر" })).toBeVisible();

  // Bulk: facts without a source are skipped, never approved.
  await service().from("bluff_facts").update({ status: "draft", source_url: null }).like("id", "bluff-%");
  await page.getByTestId("admin-type-bluff").click();
  await page.getByTestId("admin-status-draft").click();
  await page.getByTestId("admin-lang").selectOption("ar");
  await expect(page.locator('[data-testid^="row-bluff-"]').first()).toBeVisible();
  await page.getByTestId("admin-select-all").click();
  await page.getByTestId("bulk-approve").click();
  await expect(page.getByTestId("admin-message")).toContainText("تغيّر ٠");
  await expect(page.getByTestId("admin-message")).toContainText("بدون مصدر");
  await expect(page.locator('[data-testid^="row-bluff-"]').first()).toBeVisible();

  // Bulk: search narrows the list; retire one English draft, then put it back.
  await page.getByTestId("admin-type-knowme").click();
  await page.getByTestId("admin-lang").selectOption("en");
  const first = page.locator('[data-testid^="row-knowme-"]').first();
  const kid = (await first.getAttribute("data-testid"))!.replace("row-", "");
  expect(kid).toMatch(/-en$/);
  await page.getByTestId("admin-search").fill(kid);
  await expect(page.locator('[data-testid^="row-knowme-"]')).toHaveCount(1);
  await page.getByTestId(`select-${kid}`).check();
  await expect(page.getByTestId("admin-selected")).toContainText("١");
  await page.getByTestId("bulk-retire").click();
  await expect(page.getByTestId("admin-message")).toContainText("تغيّر ١");
  await expect(page.getByTestId(`row-${kid}`)).toHaveCount(0);
  await page.getByTestId("admin-status-retired").click();
  await page.getByTestId("admin-select-all").click();
  await page.getByTestId("bulk-draft").click();
  await expect(page.getByTestId("admin-message")).toContainText("تغيّر ١");
  await page.getByTestId("admin-status-draft").click();
  await expect(page.getByTestId(`row-${kid}`)).toBeVisible();
  await page.getByTestId("admin-search").fill("");
  await page.getByTestId("admin-lang").selectOption("all");

  // Reports: the reported question shows up and can be resolved.
  await page.getByTestId("admin-tab-reports").click();
  const report = page.getByTestId("reports").locator("li", { hasText: reported });
  await expect(report).toBeVisible();
  const reportId = (await report.getAttribute("data-testid"))!.replace("report-", "");
  await page.getByTestId(`resolve-${reportId}`).click();
  await expect(page.getByTestId(`report-${reportId}`)).toHaveCount(0);

  // Clean up the uploaded draft so other runs start fresh.
  await service().from("questions").delete().eq("id", "sci-0901");
});

test("an admin attaches a picture with its credit; players see it in solo trivia", async ({ page, browser }) => {
  const id = "flags-0901";
  await service().from("questions").delete().eq("id", id);
  await service().from("questions").insert({
    id, lang: "ar", category: "flags", difficulty: "easy", country_tags: [], question: "شو لون هالمربع؟",
    options: ["فيروزي", "أحمر", "أصفر", "أسود"], answer_index: 0, source_url: "https://example.org/colours", status: "draft",
  });
  await signInAsAdmin(page, "picture-admin@example.com");
  await page.getByTestId("admin-type-questions").click();
  await page.getByTestId("admin-search").fill(id);
  // A picture question can't be approved without its picture.
  await page.getByTestId(`approve-${id}`).click();
  await expect(page.getByRole("alert").filter({ hasText: "بحاجة لصورة" })).toBeVisible();

  const png = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#12A6A0" } }).png().toBuffer();
  await page.getByTestId(`image-file-${id}`).setInputFiles({ name: "square.png", mimeType: "image/png", buffer: png });
  await page.getByTestId(`image-credit-${id}`).fill("تصوير فريق سهرة");
  await page.getByTestId(`image-upload-${id}`).click();
  await expect(page.getByTestId(`image-preview-${id}`)).toBeVisible();
  const { data: row } = await service().from("questions").select("image_path, image_credit").eq("id", id).single();
  expect(row!.image_path).toMatch(/^[0-9a-f-]{36}\.webp$/);
  // Stored as WebP, resized to fit 1200×900.
  const img = await page.request.get((await page.getByTestId(`image-preview-${id}`).getAttribute("src"))!);
  expect(img.headers()["content-type"]).toBe("image/webp");
  await page.getByTestId(`approve-${id}`).click();
  await expect(page.getByTestId(`row-${id}`)).toHaveCount(0);

  // A player picks only the flags category: the picture shows above the question, with its credit.
  const player = await (await browser.newContext()).newPage();
  await player.goto("/play/trivia");
  await expect(player.getByTestId("setup-max")).not.toHaveText("…");
  for (const chip of await player.locator('section[aria-labelledby="cat-title"] button').all()) {
    const flags = (await chip.textContent())?.trim() === "أعلام";
    if ((await chip.getAttribute("aria-pressed")) === String(!flags)) await chip.click();
  }
  await player.getByRole("button", { name: "يلا نبدأ!" }).click();
  await expect(player.getByTestId("question-text")).toHaveText("شو لون هالمربع؟");
  await expect(player.getByTestId("question-image").locator("img")).toHaveJSProperty("complete", true);
  await expect(player.getByTestId("question-image")).toContainText("الصورة: تصوير فريق سهرة");

  // Removing the picture sends the question back to draft.
  await page.getByTestId("admin-status-approved").click();
  await page.getByTestId(`image-remove-${id}`).click();
  await expect(page.getByTestId(`row-${id}`)).toHaveCount(0);
  const { data: after } = await service().from("questions").select("status, image_path").eq("id", id).single();
  expect(after).toEqual({ status: "draft", image_path: null });
});

test("the pilot dashboard shows the go/no-go numbers", async ({ page }) => {
  await signInAsAdmin(page, "pilot-admin@example.com");
  await page.goto("/admin/pilot");
  await expect(page.getByTestId("pilot")).toBeVisible();
  await expect(page.getByText("نسبة الإعادة").first()).toBeVisible();
  await expect(page.getByText("رجوع اليوم السابع (فردي)")).toBeVisible();
  await expect(page.getByTestId("pilot-rooms")).toBeVisible();

  // Feedback after the night: counted per face, comments without names.
  const db = service();
  const { data: users } = await db.auth.admin.listUsers({ perPage: 1 });
  const someone = users.users[0].id;
  const code = String(1000 + Math.floor(Math.random() * 8999));
  const { data: room } = await db.from("rooms").insert({ code, host_profile_id: someone, status: "ended" }).select("id").single();
  await db.from("night_feedback").insert({ room_id: room!.id, profile_id: someone, rating: "great", comment: "تعليق من التجربة" });
  await page.reload();
  await expect(page.getByTestId("pilot-feedback")).toContainText("حلوة كتير");
  await expect(page.getByTestId("pilot-comments")).toContainText("تعليق من التجربة");
  await expect(page.getByTestId("pilot-comments")).toContainText(code);

  // The same numbers as CSV downloads (no names), for Excel or Google Sheets.
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-feedback").click()]);
  expect(download.suggestedFilename()).toMatch(/^sahra-pilot-feedback-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = readFileSync((await download.path())!, "utf8");
  expect(csv.startsWith("\uFEFFاليوم,")).toBe(true);
  expect(csv).toContain(`,${code},حلوة كتير,تعليق من التجربة`);
  const days = await page.request.get("/api/admin/pilot/export?kind=days&locale=en");
  expect(days.headers()["content-type"]).toContain("text/csv");
  expect((await days.text()).split("\r\n")[0]).toBe("\uFEFFDay,Rooms,Average players per room,Average night length (min),Replay rate,Share rate");
  const rooms = await (await page.request.get("/api/admin/pilot/export?kind=rooms")).text();
  expect(rooms).toContain(`${code},`);
  expect((await page.request.get("/api/admin/pilot/export?kind=nope")).status()).toBe(400);
  await db.from("rooms").delete().eq("id", room!.id);
});

test("the readiness checklist counts approved Arabic content per game", async ({ page }) => {
  const db = service();
  const approvedTraits = async () => {
    const { count } = await db.from("traits").select("id", { count: "exact", head: true }).eq("status", "approved").eq("lang", "ar").eq("banned", false);
    return count ?? 0;
  };
  const arabic = (n: number) => String(n).replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
  await db.from("traits").upsert({ id: "trait-0981", lang: "ar", text: "بيحب الأرقام", mood_min: "family", banned: false, status: "draft" });
  await signInAsAdmin(page, "ready-admin@example.com");
  const traits = page.getByTestId("ready-who_traits");
  await expect(page.getByTestId("readiness-verdict")).not.toHaveText("…");
  await expect(traits).toContainText(`${arabic(await approvedTraits())} معتمد من ١٦`);
  // Mafia needs no content, so it isn't listed; Kassa's lines are optional.
  await expect(page.getByTestId("ready-kassa")).toContainText("اختياري");
  await expect(page.getByTestId("ready-kassa")).not.toHaveAttribute("data-state", "blocked");

  // Tapping a game opens its drafts; approving one updates the checklist.
  await traits.click();
  await expect(page.getByTestId("admin-type-traits")).toHaveAttribute("aria-pressed", "true");
  const id = "trait-0981";
  await page.getByTestId(`approve-${id}`).click();
  await expect(page.getByTestId(`row-${id}`)).toHaveCount(0);
  await expect.poll(async () => (await traits.textContent())?.includes(`${arabic(await approvedTraits())} معتمد`)).toBe(true);

  // Games below their minimum are marked with words, not only colour.
  const blocked = page.locator('[data-testid^="ready-"][data-state="blocked"]');
  if (await blocked.count()) {
    await expect(blocked.first()).toContainText("ناقصها");
    await expect(page.getByTestId("readiness-verdict")).toContainText("لسّا");
  }
});

test("an admin downloads the questions as Excel and uploads an edited sheet", async ({ page }) => {
  const db = service();
  await db.from("questions").delete().in("id", ["sci-0950", "sci-0951"]);
  await signInAsAdmin(page, "xlsx-admin@example.com");
  await page.getByTestId("admin-tab-upload").click();

  // Download: every question, with the choices and the right answer.
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("questions-xlsx").click()]);
  expect(download.suggestedFilename()).toMatch(/^sahra-questions-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const records = sheetRecords(readXlsx(readFileSync((await download.path())!)), ["ID", "Question", "Correct (letter)"])!;
  const { count } = await db.from("questions").select("id", { count: "exact", head: true });
  expect(records).toHaveLength(count!);
  const amman = records.find((r) => r["id"] === "geo-0001")!;
  expect(amman["correct (letter)"]).toMatch(/^[A-D]$/);
  expect(amman["correct answer"]).toBe("عمّان");

  // Upload an edited sheet: one new draft question and one row with a bad letter.
  const row = (id: string, letter: string) => [id, "ar", "علوم / Science", "easy", `سؤال تجربة ${id}؟`, "أ", "ب", "ج", "د", letter, "", "", "draft", "", ""];
  const file = writeXlsx([{ name: "Trivia questions", rows: [[...QUESTION_HEADERS], row("sci-0950", "C"), row("sci-0951", "E")] }]);
  await page.getByTestId("upload-file").setInputFiles({ name: "edited.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: file });
  await expect(page.getByTestId("upload-format")).toHaveValue("xlsx");
  await expect(page.getByTestId("upload-xlsx-name")).toContainText("edited.xlsx");
  await page.getByTestId("upload-submit").click();
  await expect(page.getByTestId("upload-result")).toContainText("انرفع ١ صف");
  await expect(page.getByTestId("upload-result")).toContainText("١ صف فيه مشكلة");
  const { data } = await db.from("questions").select("category, answer_index, status").eq("id", "sci-0950").single();
  expect(data).toEqual({ category: "sci", answer_index: 2, status: "draft" });
  const { count: bad } = await db.from("questions").select("id", { count: "exact", head: true }).eq("id", "sci-0951");
  expect(bad).toBe(0);
});

test("one Excel workbook holds every content type and uploads them all at once", async ({ page }) => {
  const db = service();
  await db.from("prompts").delete().eq("id", "prompt-0950");
  await db.from("traits").upsert({ id: "trait-0990", lang: "ar", text: "صفة ممنوعة للتجربة", mood_min: "family", banned: true, status: "retired" });
  await signInAsAdmin(page, "xlsx-all-admin@example.com");
  await page.getByTestId("admin-tab-upload").click();

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("content-xlsx").click()]);
  expect(download.suggestedFilename()).toMatch(/^sahra-content-.*\.xlsx$/);
  const sheets = readXlsx(readFileSync((await download.path())!));
  expect(sheets.map((x) => x.name)).toEqual(SHEETS.map((x) => x.sheet));
  const { count: prompts } = await db.from("prompts").select("id", { count: "exact", head: true });
  expect(sheetByName(sheets, "Secret prompts", ["ID", "Prompt"])).toHaveLength(prompts!);
  // Banned traits are never in the sheet.
  expect(sheetByName(sheets, "Who among us traits", ["ID"])!.some((r) => r["id"] === "trait-0990")).toBe(false);

  // Upload: a new prompt, a charades word, and an attempt to un-ban a trait (refused).
  const file = writeXlsx([
    { name: "Secret prompts", rows: [["ID", "Language", "Prompt", "Mood (lowest)", "Status"], ["prompt-0950", "ar", "شو أكثر إشي بتحبه بالشتا؟", "family", "draft"]] },
    { name: "Charades words", rows: [["Language", "Word", "Category", "Difficulty (1-3)", "Status"], ["ar", "كنافة تجربة", "أكلات", 2, "draft"]] },
    { name: "Who among us traits", rows: [["ID", "Language", "Trait (مين فينا…؟)", "Mood (lowest)", "Status"], ["trait-0990", "ar", "صفة عادية", "family", "draft"]] },
  ]);
  await page.getByTestId("upload-file").setInputFiles({ name: "all.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: file });
  await page.getByTestId("upload-submit").click();
  await expect(page.getByTestId("upload-result")).toContainText("انرفع ٢ صف");
  await expect(page.getByTestId("upload-sheet-prompts")).toContainText("انرفع ١");
  await expect(page.getByTestId("upload-sheet-traits")).toContainText("فيه مشكلة ١");
  await expect(page.getByTestId("upload-result")).toContainText("banned traits can't be changed");
  expect((await db.from("prompts").select("text, status").eq("id", "prompt-0950").single()).data).toEqual({ text: "شو أكثر إشي بتحبه بالشتا؟", status: "draft" });
  expect((await db.from("charades_words").select("difficulty").eq("word", "كنافة تجربة").single()).data).toEqual({ difficulty: 2 });
  expect((await db.from("traits").select("text, banned").eq("id", "trait-0990").single()).data).toEqual({ text: "صفة ممنوعة للتجربة", banned: true });
});
