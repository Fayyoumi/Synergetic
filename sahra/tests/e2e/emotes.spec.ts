import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Browser } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  readFileSync(path.join(__dirname, "../../.env.local"), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const db = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

/** Stickers during a night: a TV and two phones, against a live Supabase. */

test.skip(() => test.info().project.name !== "host-720p", "multi-device tests run once, on the host viewport");

async function phone(browser: Browser, code: string, name: string) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(`/join/${code}`);
  await page.getByLabel("اسمك").fill(name);
  await page.getByTestId("consent").check();
  await page.getByRole("button", { name: "ادخل السهرة" }).click();
  await expect(page.getByTestId("player-lobby")).toBeVisible();
  return { ctx, page };
}

test("players send stickers; the TV and other phones see them; the server enforces the rules", async ({ page: host, browser }) => {
  await host.goto("/play/group");
  await host.getByTestId("create-trivia_team").click();
  await host.waitForURL(/\/host\/\d{4}$/);
  const code = (await host.getByTestId("room-code").textContent())!.trim();
  const layla = await phone(browser, code, "ليلى");
  const karim = await phone(browser, code, "كريم");
  await expect(host.getByTestId("player-list").locator("li")).toHaveCount(2);

  // Layla sends "هههه": it floats up on the TV and on Karim's phone, with her name.
  await layla.page.getByTestId("emote-open").click();
  // Family night: the teasing stickers aren't offered.
  await expect(layla.page.getByTestId("emote-easy")).toHaveCount(0);
  await layla.page.getByTestId("emote-haha").click();
  const onTv = host.locator('[data-testid="emote-floater"][data-emote="haha"]');
  await expect(onTv).toBeVisible();
  await expect(onTv).toContainText("ليلى");
  await expect(karim.page.locator('[data-testid="emote-floater"][data-emote="haha"]')).toBeVisible();
  // It goes away on its own.
  await expect(onTv).toHaveCount(0, { timeout: 6000 });

  // Rate limit: a second sticker straight away is refused by the server.
  const first = await layla.page.request.post(`/api/rooms/${code}/emote`, { data: { emote: "wow" } });
  expect(first.status()).toBe(200);
  const again = await layla.page.request.post(`/api/rooms/${code}/emote`, { data: { emote: "wow" } });
  expect(again.status()).toBe(429);
  expect((await again.json()).error).toBe("emote_too_fast");

  // Mood: a Friends-only sticker can't be sent on a Family night, even by calling the API.
  const cheeky = await karim.page.request.post(`/api/rooms/${code}/emote`, { data: { emote: "easy" } });
  expect(cheeky.status()).toBe(403);
  // Shop packs: only owners can send their stickers.
  const notOwned = await karim.page.request.post(`/api/rooms/${code}/emote`, { data: { emote: "hala" } });
  expect(notOwned.status()).toBe(403);
  const karimId = (await (await karim.page.request.get("/api/me")).json()).profile.id;
  await db().from("owned_items").insert({ profile_id: karimId, item_id: "stickers_jordan", source: "grant" });
  const owned = await karim.page.request.post(`/api/rooms/${code}/emote`, { data: { emote: "hala" } });
  expect(owned.status()).toBe(200);
  await expect(host.locator('[data-testid="emote-floater"][data-emote="hala"]')).toBeVisible();
  await karim.page.reload();
  await karim.page.getByTestId("emote-open").click();
  await expect(karim.page.getByTestId("emote-hala")).toBeVisible();
  await karim.page.getByTestId("emote-open").click();
  await karim.page.waitForTimeout(2100);
  const unknown = await karim.page.request.post(`/api/rooms/${code}/emote`, { data: { emote: "not-a-sticker" } });
  expect(unknown.status()).toBe(403);

  // Visitors who aren't seated can't send stickers.
  const outsider = await (await browser.newContext()).newPage();
  await outsider.goto("/");
  const refused = await outsider.request.post(`/api/rooms/${code}/emote`, { data: { emote: "haha" } });
  expect([401, 403]).toContain(refused.status());

  // Friends night: the teasing stickers appear in the tray.
  await host.getByRole("radio", { name: /شلة/ }).click();
  await layla.page.waitForTimeout(500);
  await layla.page.getByTestId("emote-open").click();
  await expect(layla.page.getByTestId("emote-easy")).toBeVisible();
  await layla.page.getByTestId("emote-open").click();

  // The host switches stickers off: the tray disappears and the server refuses them.
  await host.getByTestId("host-emotes-toggle").click();
  await expect(host.getByTestId("host-emotes-toggle")).toHaveAttribute("aria-pressed", "false");
  await expect(karim.page.getByTestId("emote-tray")).toHaveCount(0);
  const off = await karim.page.request.post(`/api/rooms/${code}/emote`, { data: { emote: "haha" } });
  expect(off.status()).toBe(409);

  // ...and back on.
  await host.getByTestId("host-emotes-toggle").click();
  await expect(karim.page.getByTestId("emote-tray")).toBeVisible();

  // Stickers also work during a game (the tray stays on the game screen).
  await host.getByRole("button", { name: "٥ أسئلة", exact: true }).click();
  await host.getByTestId("host-start").click();
  await expect(karim.page.getByTestId("player-game")).toBeVisible();
  await karim.page.getByTestId("emote-open").click();
  await karim.page.getByTestId("emote-kassa_laugh").click();
  await expect(host.locator('[data-testid="emote-floater"][data-emote="kassa_laugh"]')).toBeVisible();

  await layla.ctx.close();
  await karim.ctx.close();
});
