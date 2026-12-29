import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/** "Name them all" (solo timed lists) against the local Supabase. */

test.skip(() => test.info().project.name !== "phone", "runs once, on the phone project");
test.describe.configure({ mode: "serial" });

const env = Object.fromEntries(
  readFileSync(path.join(__dirname, "../../.env.local"), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const db = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const GOVS = ["عمّان", "إربد", "الزرقاء", "البلقاء", "مادبا", "الكرك", "الطفيلة", "معان", "العقبة", "المفرق", "جرش", "عجلون"];

async function only(listId: string) {
  await db().from("name_lists").update({ status: "draft" }).like("id", "list-%");
  if (listId) await db().from("name_lists").update({ status: "approved", source_url: "https://example.org/list" }).eq("id", listId);
}
async function say(page: Page, text: string) {
  await page.getByTestId("name-all-input").fill(text);
  await page.getByTestId("name-all-input").press("Enter");
}

test("drafts never play; names are checked loosely; all twelve earn the bonus", async ({ page }) => {
  await only("");
  await page.goto("/play/name-all");
  await page.getByTestId("name-all-start").click();
  await expect(page.getByTestId("name-all-error")).toContainText("ما في قوائم معتمدة");

  await only("list-0001");
  const started = page.waitForResponse((r) => r.url().endsWith("/api/name-all") && r.request().postDataJSON().action === "start");
  await page.getByTestId("name-all-start").click();
  // The answers never reach the phone before they're found.
  expect(JSON.stringify(await (await started).json())).not.toContain("عجلون");
  await expect(page.getByTestId("name-all-title")).toHaveText("محافظات الأردن");
  await expect(page.getByTestId("name-all-progress")).toHaveText("٠ من ١٢");

  await say(page, "دمشق");
  await expect(page.getByTestId("name-all-feedback")).toHaveAttribute("data-kind", "miss");
  await say(page, "عمان"); // no shadda: still counts
  await expect(page.getByTestId("name-all-feedback")).toHaveText("صح! «عمّان»");
  await say(page, "عمّان");
  await expect(page.getByTestId("name-all-feedback")).toHaveAttribute("data-kind", "already");
  await say(page, "زرقا"); // no "ال", no hamza
  await expect(page.getByTestId("name-all-progress")).toHaveText("٢ من ١٢");

  for (const g of GOVS.filter((g) => g !== "عمّان" && g !== "الزرقاء")) {
    await say(page, g);
    if (g !== "عجلون") await expect(page.getByTestId("name-all-feedback")).toContainText(g);
  }
  await expect(page.getByTestId("name-all-results")).toBeVisible();
  await expect(page.getByTestId("name-all-score")).toHaveAttribute("data-done", "true");
  await expect(page.getByTestId("name-all-score")).toHaveText("١٬٧٠٠");
  await expect(page.getByTestId("name-all-all")).toBeVisible();
  await expect(page.getByTestId("name-all-missed")).toHaveCount(0);

  // The profile's collection: first game + list master earned, the rest locked with how to earn them.
  await page.goto("/profile");
  await expect(page.getByTestId("badges-count")).toHaveText("٢ من ١٧");
  await expect(page.getByTestId("badge-list_master")).toHaveAttribute("data-earned", "true");
  await expect(page.getByTestId("badge-first_round")).toHaveAttribute("data-earned", "true");
  await expect(page.getByTestId("badge-mafia_boss")).toHaveAttribute("data-earned", "false");
  await expect(page.getByTestId("badge-mafia_boss")).toContainText("اربح مع المافيا.");
  if (process.env.SHOTS) await page.getByTestId("badge-collection").screenshot({ path: process.env.SHOTS.replace(".png", "-badges.png") });
});

test("when the time runs out the server ends the game; late names don't count", async ({ page }) => {
  await only("list-0007");
  await page.goto("/play/name-all");
  await page.getByTestId("name-all-start").click();
  await expect(page.getByTestId("name-all-title")).toHaveText("الحواس الخمس");
  await say(page, "النظر"); // an alias of البصر
  await expect(page.getByTestId("name-all-feedback")).toHaveText("صح! «البصر»");

  // Jump the clock: the game started 31 seconds ago (the list has 30).
  const gameId = await page.evaluate(() => sessionStorage.getItem("sahra:name-all"));
  const { data: g } = await db().from("games").select("progress").eq("id", gameId!).single();
  await db().from("games").update({ progress: { ...g!.progress, startedAt: Date.now() - 33_000 } }).eq("id", gameId!);

  const late = await page.request.post("/api/name-all", { data: { action: "guess", gameId, text: "السمع" } }).then((r) => r.json());
  expect(late.match).toBe("late");
  expect(late.game.phase).toBe("finished");
  expect(late.game.summary).toMatchObject({ points: 100, found: 1, total: 5, allFound: false });
  expect(late.game.summary.missed).toEqual(["السمع", "الشم", "الذوق", "اللمس"]);

  // After a refresh the phone shows the results, with what was missed.
  await page.reload();
  await expect(page.getByTestId("name-all-results")).toBeVisible();
  await expect(page.getByTestId("name-all-count")).toHaveText("١ من ٥");
  await expect(page.getByTestId("name-all-missed")).toContainText("اللمس");
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS, fullPage: true });
  await page.reload();
  await expect(page.getByTestId("name-all-intro")).toBeVisible(); // and only once
  await only("list-0001");
});
