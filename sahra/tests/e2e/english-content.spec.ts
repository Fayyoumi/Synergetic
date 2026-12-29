import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/** English players get English content when it's approved, and Arabic otherwise; Arabic players never get English. */

test.skip(() => test.info().project.name !== "phone", "runs once, on the phone project");
test.describe.configure({ mode: "serial" });

const env = Object.fromEntries(
  readFileSync(path.join(__dirname, "../../.env.local"), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const db = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
async function onlyLists(ids: string[]) {
  await db().from("name_lists").update({ status: "draft" }).like("id", "list-%");
  if (ids.length) await db().from("name_lists").update({ status: "approved", source_url: "https://example.org/list" }).in("id", ids);
}

test("Name them all: English when approved, Arabic fallback, and never English for Arabic players", async ({ page }) => {
  await onlyLists(["list-0001-en"]);
  await page.goto("/play/name-all");
  await page.getByTestId("name-all-start").click();
  await expect(page.getByTestId("name-all-error")).toContainText("ما في قوائم معتمدة");

  await page.goto("/en/play/name-all");
  await page.getByTestId("name-all-start").click();
  await expect(page.getByTestId("name-all-title")).toHaveText("Jordan's governorates");
  await page.getByTestId("name-all-input").fill("the amman");
  await page.getByTestId("name-all-input").press("Enter");
  await expect(page.getByTestId("name-all-found")).toContainText("Amman");

  // Only Arabic approved: English players still get a game, in Arabic.
  await onlyLists(["list-0001"]);
  await page.evaluate(() => sessionStorage.clear());
  await page.goto("/en/play/name-all");
  await page.getByTestId("name-all-start").click();
  await expect(page.getByTestId("name-all-title")).toHaveText("محافظات الأردن");
  await onlyLists([]);
});

test("Map quiz: English names and titles under /en", async ({ page }) => {
  await db().from("map_sets").update({ status: "approved" }).eq("id", "map-0001");
  await page.goto("/en/play/map");
  await page.getByTestId("map-start").click();
  await expect(page.getByTestId("map-target")).toHaveText(/^Where is [A-Z][A-Za-z' -]+\?$/);
  await db().from("map_sets").update({ status: "draft" }).eq("id", "map-0001");
});

test("a room created from the English site is an English room", async ({ page }) => {
  await page.goto("/en/play/group");
  await page.getByTestId("create-know_me").click();
  await page.waitForURL(/\/en\/host\/\d{4}$/);
  const code = page.url().slice(-4);
  const { data } = await db().from("rooms").select("locale").eq("code", code).neq("status", "ended").single();
  expect(data!.locale).toBe("en");
});
