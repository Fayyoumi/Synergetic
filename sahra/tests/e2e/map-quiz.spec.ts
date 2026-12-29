import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/** Map quiz against the local Supabase. */

test.skip(() => test.info().project.name !== "phone", "runs once, on the phone project");
test.describe.configure({ mode: "serial" });

const env = Object.fromEntries(
  readFileSync(path.join(__dirname, "../../.env.local"), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const db = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const setStatus = (status: "draft" | "approved") => db().from("map_sets").update({ status }).eq("id", "map-0001");

/** The stored game: which shape index is the answer now (the test peeks, players can't). */
async function answerNow(page: Page): Promise<number> {
  const gameId = await page.evaluate(() => sessionStorage.getItem("sahra:map-quiz"));
  const { data } = await db().from("games").select("progress").eq("id", gameId!).single();
  return data!.progress.order[data!.progress.index];
}

test("drafts never play; taps are checked by the server; all right earns the bonus", async ({ page }) => {
  await setStatus("draft");
  await page.goto("/play/map");
  await page.getByTestId("map-start").click();
  await expect(page.getByTestId("map-error")).toContainText("ما في خرائط معتمدة");

  await setStatus("approved");
  const started = page.waitForResponse((r) => r.url().endsWith("/api/map-quiz") && r.request().postDataJSON().action === "start");
  await page.getByTestId("map-start").click();
  const body = JSON.stringify(await (await started).json());
  // Shapes only: no region ids, and the only name sent is the one being asked.
  expect(body).not.toContain("JO-");
  const names = ["إربد", "البلقاء", "الزرقاء", "الطفيلة", "العقبة", "الكرك", "المفرق", "جرش", "عجلون", "عمّان", "مادبا", "معان"];
  expect(names.filter((n) => body.includes(`"${n}"`))).toHaveLength(1);

  await expect(page.getByTestId("map-board").locator('[data-testid^="map-region-"]')).toHaveCount(12);
  await expect(page.getByTestId("map-board").locator('[data-testid^="map-dot-"]')).toHaveCount(2);
  let total = 0;
  for (let i = 0; i < 10; i++) {
    await expect(page.getByTestId("map-game")).toHaveAttribute("data-phase", "question");
    const target = await answerNow(page);
    const res = page.waitForResponse((r) => r.url().endsWith("/api/map-quiz") && r.request().postDataJSON().action === "answer");
    // Small regions have a round target on top of the shape.
    const dot = page.getByTestId(`map-dot-${target}`);
    await ((await dot.count()) ? dot : page.getByTestId(`map-region-${target}`)).dispatchEvent("click");
    const last = (await (await res).json()).game.last;
    expect(last.correct).toBe(true);
    expect(last.points).toBeGreaterThanOrEqual(180);
    total += last.points;
    await expect(page.getByTestId("map-feedback")).toHaveAttribute("data-correct", "true");
    await page.getByTestId("map-next").click();
  }
  await expect(page.getByTestId("map-results")).toBeVisible();
  await expect(page.getByTestId("map-all")).toBeVisible();
  await expect(page.getByTestId("map-correct")).toHaveText("١٠ من ١٠ صح");
  await expect(page.getByTestId("map-score")).toHaveAttribute("data-done", "true");
  const shown = (await page.getByTestId("map-score").textContent())!.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g, "");
  expect(Number(shown)).toBe(total + 300);
});

test("a wrong tap and a timeout score 0 and show where it was", async ({ page }) => {
  await setStatus("approved");
  await page.goto("/play/map");
  await page.getByTestId("map-start").click();
  await expect(page.getByTestId("map-game")).toHaveAttribute("data-phase", "question");
  const target = await answerNow(page);
  await page.getByTestId(`map-region-${target === 0 ? 1 : 0}`).dispatchEvent("click");
  await expect(page.getByTestId("map-feedback")).toHaveAttribute("data-correct", "false");
  await expect(page.getByTestId("map-feedback")).toContainText("هون");
  await expect(page.getByTestId("map-running")).toHaveText("نقاطك: ٠");
  await page.getByTestId("map-next").click();

  // Let the clock run out: the phone sends the timeout and the server agrees.
  await expect(page.getByTestId("map-feedback")).toContainText("خلص الوقت!", { timeout: 15_000 });
  await expect(page.getByTestId("map-running")).toHaveText("نقاطك: ٠");
  await setStatus("draft");
});
