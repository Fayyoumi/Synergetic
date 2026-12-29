import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/** Streak freezes ("الترمس"): bought in the shop, used by themselves when you come back. */

test.skip(() => test.info().project.name !== "phone", "runs once, on the phone project");

const env = Object.fromEntries(
  readFileSync(path.join(__dirname, "../../.env.local"), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const db = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
type Seed = { question: string; options: string[]; answer_index: number };
const seed: Seed[] = JSON.parse(readFileSync(path.join(__dirname, "../../content/questions.json"), "utf8"));
const ammanDay = (offset: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Amman", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + offset * 86_400_000));

async function meId(page: Page): Promise<string> {
  await page.goto("/");
  await expect(page.getByTestId("player-card")).toHaveAttribute("aria-busy", "false");
  return (await (await page.request.get("/api/me")).json()).profile.id;
}

test("two thermoses cover two missed days; the shop stops at two", async ({ page }) => {
  const id = await meId(page);
  await db().rpc("wallet_grant", { p_profile: id, p_tokens: 160, p_reason: "grant", p_ref: `e2e-freeze-${Date.now()}` });

  await page.goto("/shop");
  await expect(page.getByTestId("freeze-held")).toContainText("عندك ٠ من ٢");
  for (const n of ["١", "٢"]) {
    await page.getByTestId("buy-streak_freeze").click();
    await expect(page.getByTestId("confirm-dialog")).toContainText("ما بغيّر ولا نقطة");
    await page.getByTestId("confirm-buy").click();
    await expect(page.getByTestId("freeze-held")).toContainText(`عندك ${n} من ٢`);
  }
  await expect(page.getByTestId("buy-streak_freeze")).toHaveCount(0);
  const third = await page.request.post("/api/shop", { data: { action: "buy_freeze" } });
  expect(third.status()).toBe(409);
  expect((await third.json()).error).toBe("full");

  // A 6-day streak, last played three days ago: two days missed.
  await db().from("profiles").update({ current_streak: 6, longest_streak: 6, last_played_on: ammanDay(-3) }).eq("id", id);
  await page.goto("/profile");
  await expect(page.getByTestId("profile-freezes")).toContainText("فاتك يومين");

  // Play the daily challenge: the thermoses are used and the streak carries on (6 + 2 covered + today).
  await page.goto("/play/daily");
  await page.getByRole("button", { name: "يلا نبدأ!" }).click();
  const q = (await page.getByTestId("question-text").textContent())!.trim();
  const right = seed.find((s) => s.question === q)!;
  await page.locator('[data-testid^="option-"]', { hasText: right.options[right.answer_index] }).first().click();
  await page.getByTestId("next").click();
  await expect(page.getByTestId("freeze-used")).toContainText("ترمسين حفظوا سلسلتك!");
  await expect(page.getByText("سلسلة الأيام: ٩")).toBeVisible();

  const { data: w } = await db().from("wallets").select("streak_freezes").eq("profile_id", id).single();
  expect(w?.streak_freezes).toBe(0);
  const { data: p } = await db().from("profiles").select("current_streak").eq("id", id).single();
  expect(p?.current_streak).toBe(9);
});
