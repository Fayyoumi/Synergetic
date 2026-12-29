import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/** The country cup against the local Supabase. */

test.skip(() => test.info().project.name !== "phone", "runs once, on the phone project");

const env = Object.fromEntries(
  readFileSync(path.join(__dirname, "../../.env.local"), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const db = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

/** Three players from `country` earn XP this week. */
async function seed(country: string, xp: number[]) {
  const ids: string[] = [];
  for (const x of xp) {
    const { data } = await db().auth.admin.createUser({ email: `cup-${country}-${Date.now()}-${Math.random()}@example.com`, email_confirm: true });
    const id = data.user!.id;
    ids.push(id);
    await db().from("profiles").update({ country }).eq("id", id);
    const { data: g } = await db().from("games").insert({ type: "trivia_classic", profile_id: id }).select("id").single();
    await db().from("scores").insert({ game_id: g!.id, profile_id: id, points: x * 10, xp: x });
  }
  return ids;
}

test("pick a country once; countries rank by average XP; small ones wait", async ({ page }) => {
  const users = [...(await seed("KM", [30, 60, 90])), ...(await seed("DJ", [500]))];

  await page.goto("/cup");
  await expect(page.getByTestId("cup-screen")).toBeVisible();
  // Comoros: 3 active players, average 60. Djibouti: only 1, so it waits.
  await expect(page.getByTestId("cup-avg-KM")).toContainText("٦٠");
  await expect(page.getByTestId("cup-waiting").getByTestId("cup-row-DJ")).toContainText("بدها ٣ لاعبين نشيطين");
  await expect(page.getByTestId("cup-standings").getByTestId("cup-row-DJ")).toHaveCount(0);

  await page.getByTestId("cup-select").selectOption("KM");
  await page.getByTestId("cup-save").click();
  await expect(page.getByTestId("cup-mine")).toContainText("بلدك: جزر القمر");
  await expect(page.getByTestId("cup-row-KM")).toContainText("بلدك");
  // Changing again is locked for 30 days.
  await expect(page.getByTestId("cup-select")).toBeDisabled();
  await expect(page.getByTestId("cup-locked")).toContainText("مرة كل ٣٠ يوم");
  const r = await page.request.patch("/api/cup", { data: { country: "JO" } });
  expect(r.status()).toBe(409);

  // The home card links here.
  await page.goto("/");
  await page.getByTestId("home-cup").click();
  await expect(page).toHaveURL(/\/cup$/);

  for (const id of users) await db().auth.admin.deleteUser(id);
});
