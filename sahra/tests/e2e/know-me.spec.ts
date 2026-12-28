import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/** "Do you know me?": 1 TV + 3 phones, a full game against a live Supabase. */

test.skip(() => test.info().project.name !== "host-720p", "multi-device tests run once, on the host viewport");

const env = Object.fromEntries(
  readFileSync(path.join(__dirname, "../../.env.local"), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const db = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function phone(browser: Browser, code: string, name: string) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(`/join/${code}`);
  await page.getByLabel("اسمك").fill(name);
  await page.getByTestId("consent").check();
  await page.getByRole("button", { name: "ادخل السهرة" }).click();
  await expect(page.getByTestId("player-lobby")).toBeVisible();
  return { page, name };
}

test("drafts never play; the hot seat answers, the others guess, points add up", async ({ page: host, browser }) => {
  test.slow();
  // Questions are drafts until approved: the game refuses to start.
  await db().from("knowme_questions").update({ status: "draft" }).like("id", "knowme-%");

  await host.goto("/play/group");
  await host.getByTestId("create-know_me").click();
  await host.waitForURL(/\/host\/\d{4}$/);
  const code = (await host.getByTestId("room-code").textContent())!.trim();
  const phones = [await phone(browser, code, "ليلى"), await phone(browser, code, "كريم"), await phone(browser, code, "سارة")];
  await host.getByTestId("host-start").click();
  await expect(host.getByRole("alert").filter({ hasText: "ما في أسئلة معتمدة" })).toBeVisible();

  // An admin approves the Family questions (the Friends-only ones stay off a Family night).
  await db().from("knowme_questions").update({ status: "approved" }).eq("mood_min", "family");
  await host.getByTestId("host-start").click();
  await expect(host.getByTestId("host-knowme")).toHaveAttribute("data-phase", "answer_open");

  const totals: Record<string, number> = { ليلى: 0, كريم: 0, سارة: 0 };
  for (let round = 0; round < 3; round++) {
    await expect(host.getByTestId("host-knowme")).toHaveAttribute("data-phase", "answer_open");
    const hotName = (await host.getByTestId("knowme-hot").textContent())!;
    const hot = phones.find((p) => hotName.includes(p.name))!;
    const [right, wrong] = phones.filter((p) => p !== hot);
    await expect(hot.page.getByTestId("phone-knowme")).toHaveAttribute("data-hot", "true");
    await expect(right.page.getByTestId("knowme-who")).toContainText(hot.name);

    await hot.page.getByTestId("knowme-option-0").click();
    await expect(hot.page.getByTestId("knowme-locked")).toBeVisible();
    // The answer stays secret until everyone has picked.
    const state = await right.page.request.get(`/api/rooms/${code}/game`).then((r) => r.json());
    expect(state.game.result).toBeNull();
    expect(JSON.stringify(state)).not.toContain('"choice"');
    await expect(host.getByTestId("knowme-picked-count")).toContainText("جاوب ١ من ٣");
    // Picks are checked: no second pick, no option that doesn't exist.
    const again = await hot.page.request.post(`/api/rooms/${code}/pick`, { data: { index: round, choice: 1 } }).then((r) => r.json());
    expect(again.error).toBe("already_picked");

    await right.page.getByTestId("knowme-option-0").click();
    await wrong.page.getByTestId("knowme-option-1").click();

    await expect(host.getByTestId("host-knowme")).toHaveAttribute("data-phase", "reveal");
    await expect(host.getByTestId("knowme-tv-option-0")).toHaveAttribute("data-answer", "true");
    await expect(host.getByTestId("knowme-tv-option-0")).toContainText(right.name);
    await expect(host.getByTestId("kassa-line")).toContainText(`${right.name} بيعرف ${hot.name} منيح!`);
    await expect(right.page.getByTestId("knowme-right")).toBeVisible();
    await expect(wrong.page.getByTestId("knowme-wrong")).toBeVisible();
    totals[right.name] += 100;
    totals[hot.name] += 50;
    await host.getByTestId("host-advance").click();
  }

  await expect(host.getByTestId("host-knowme")).toHaveAttribute("data-phase", "final");
  for (const p of phones) {
    await expect(p.page.getByTestId("knowme-my-points")).toContainText(String(totals[p.name]).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]));
  }
  await expect(host.getByTestId("knowme-standings")).toBeVisible();
  await host.getByTestId("play-again").click();
  await expect(host.getByTestId("host-start")).toBeVisible();
});
