import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/** Weekly leagues against the local Supabase: who may join, standings, and last week's move. */

test.skip(() => test.info().project.name !== "phone", "league flows run once, on the phone project");

const env = Object.fromEntries(
  readFileSync(path.join(__dirname, "../../.env.local"), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const db = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function me(page: Page): Promise<string> {
  return (await (await page.request.get("/api/me")).json()).profile.id;
}
async function patch(page: Page, body: Record<string, unknown>) {
  expect((await page.request.patch("/api/me", { data: body })).ok()).toBe(true);
}
/** A finished solo game worth `xp` this week (what solo_finish writes). */
async function earn(id: string, xp: number) {
  const s = db();
  const { data: g, error } = await s.from("games").insert({ type: "trivia_classic", profile_id: id, ended_at: new Date().toISOString() }).select("id").single();
  expect(error).toBeNull();
  const { error: e2 } = await s.from("scores").insert({ game_id: g!.id, profile_id: id, points: xp * 10, xp });
  expect(e2).toBeNull();
}

test("no birth year: asked to add one; then a game puts you in the Bronze league", async ({ page }) => {
  await page.goto("/leagues");
  await expect(page.getByTestId("league-screen")).toHaveAttribute("data-access", "needs_birth_year");
  await expect(page.getByTestId("league-add-year")).toBeVisible();
  const id = await me(page);
  await earn(id, 30); // played before adding a birth year: counts once they're eligible

  await patch(page, { birth_year: 1990, display_name: "نادر" });
  await page.reload();
  await expect(page.getByTestId("league-screen")).toHaveAttribute("data-access", "ok");
  await expect(page.getByTestId("league-tier")).toHaveText("الدوري البرونزي");
  await expect(page.getByTestId("league-me")).toContainText("نادر");
  await expect(page.getByTestId("league-me")).toContainText("٣٠ خبرة");
  await expect(page.getByTestId("league-my-rank")).toContainText("مركزك:");

  // More XP this week moves the number; the home card links here.
  await earn(id, 25);
  await page.goto("/");
  await expect(page.getByTestId("home-league")).toContainText("مركزك:");
  await page.getByTestId("home-league").click();
  await expect(page.getByTestId("league-me")).toContainText("٥٥ خبرة");
  await expect(page.getByTestId("tier-badge").first()).toHaveAttribute("data-tier", "1");
});

test("promoted last week: celebrated, and this week starts in Silver", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("player-card")).toHaveAttribute("aria-busy", "false");
  await patch(page, { birth_year: 1985, display_name: "هالة" });
  const id = await me(page);
  const s = db();
  const { data: week } = await s.rpc("league_week", { p_at: new Date().toISOString() });
  const last = new Date(`${week}T00:00:00Z`);
  last.setUTCDate(last.getUTCDate() - 7);
  const lastWeek = last.toISOString().slice(0, 10);
  const { data: g } = await s.from("league_groups").insert({ week_start: lastWeek, tier: 1, resolved_at: new Date().toISOString() }).select("id").single();
  await s.from("league_members").insert({ group_id: g!.id, profile_id: id, week_start: lastWeek, final_rank: 1, final_xp: 120, result: "up" });
  await s.from("league_players").upsert({ profile_id: id, tier: 2 });
  // Top of the group, above any player earlier runs left in it (later runs earn more).
  await earn(id, Math.floor(Date.now() / 1000) - 1_700_000_000);

  await page.goto("/leagues");
  await expect(page.getByTestId("league-last")).toHaveAttribute("data-result", "up");
  await expect(page.getByTestId("league-last")).toContainText("طلعت للدوري الفضي!");
  await expect(page.getByTestId("league-tier")).toHaveText("الدوري الفضي");
  await expect(page.getByTestId("league-me")).toHaveAttribute("data-zone", "up");
  await expect(page.getByTestId("league-my-rank")).toContainText("مركزك: ١ من");
});

test("under-18s don't join public leagues", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("player-card")).toHaveAttribute("aria-busy", "false");
  await patch(page, { birth_year: new Date().getFullYear() - 13 });
  const id = await me(page);
  await earn(id, 40);
  await page.goto("/leagues");
  await expect(page.getByTestId("league-screen")).toHaveAttribute("data-access", "minor");
  await expect(page.getByTestId("league-locked")).toContainText("الدوريات للكبار");
  const { count } = await db().from("league_members").select("profile_id", { count: "exact", head: true }).eq("profile_id", id);
  expect(count).toBe(0);
});
