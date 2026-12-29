import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/** "Who wrote it?": 1 TV + 3 phones, a full game against a live Supabase. */

test.skip(() => test.info().project.name !== "host-720p", "multi-device tests run once, on the host viewport");

const env = Object.fromEntries(
  readFileSync(path.join(__dirname, "../../.env.local"), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const db = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const ar = (n: number) => n.toLocaleString("en-US").replace(/,/g, "٬").replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]);
type P = { page: Page; name: string };

async function phone(browser: Browser, code: string, name: string): Promise<P> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(`/join/${code}`);
  await page.getByLabel("اسمك").fill(name);
  await page.getByTestId("consent").check();
  await page.getByRole("button", { name: "ادخل السهرة" }).click();
  await expect(page.getByTestId("player-lobby")).toBeVisible();
  return { page, name };
}

async function writeAll(players: P[], set: number) {
  for (const p of players) {
    await p.page.getByTestId("who-wrote-input").fill(`جواب ${p.name} ${set}`);
    await p.page.getByTestId("who-wrote-send").click();
    await expect(p.page.getByTestId("who-wrote-written").or(p.page.locator('[data-testid="phone-who-wrote"][data-phase="guess_open"]'))).toBeVisible();
  }
}

/** The card on the TV, and who wrote it (from the text we typed). */
async function card(host: Page, players: P[]) {
  await expect(host.getByTestId("host-who-wrote")).toHaveAttribute("data-phase", "guess_open");
  const text = (await host.getByTestId("who-wrote-tv-card").textContent())!.trim();
  const author = players.find((p) => text.startsWith(`جواب ${p.name} `))!;
  return { text, author, others: players.filter((p) => p !== author) };
}

test("answers stay anonymous until the reveal; authors can skip or hide theirs; right guesses and fooled guessers score", async ({ page: host, browser }) => {
  test.slow();
  await host.goto("/play/group");
  await host.getByTestId("create-who_wrote").click();
  await host.waitForURL(/\/host\/\d{4}$/);
  const code = (await host.getByTestId("room-code").textContent())!.trim();
  const players = [await phone(browser, code, "هالة"), await phone(browser, code, "يزن"), await phone(browser, code, "رشا")];
  const total: Record<string, number> = { هالة: 0, يزن: 0, رشا: 0 };

  await host.getByTestId("host-start").click();
  await expect(host.getByTestId("host-who-wrote")).toHaveAttribute("data-phase", "write_open");
  await writeAll(players, 1);

  // Card 1: the author keeps a straight face; both others guess right.
  let c = await card(host, players);
  await expect(c.author.page.getByTestId("who-wrote-mine")).toBeVisible();
  for (const o of c.others) await expect(o.page.getByTestId("who-wrote-mine")).toHaveCount(0);
  // Nothing on the TV or in the public state names the author yet.
  const pub = await c.others[0].page.request.get(`/api/rooms/${code}/game`).then((r) => r.json());
  expect(pub.game.result).toBeNull();
  await c.author.page.getByTestId("who-wrote-keep").click();
  await expect(host.getByTestId("who-wrote-count")).toContainText("خلّص ١ من ٣");
  for (const o of c.others) {
    await o.page.getByTestId(`who-wrote-guess-${c.author.name}`).click();
    total[o.name] += 100;
  }
  await expect(host.getByTestId("host-who-wrote")).toHaveAttribute("data-phase", "reveal");
  await expect(host.getByTestId("kassa-line")).toContainText(`كتبها ${c.author.name}!`);
  await expect(c.others[0].page.getByTestId("who-wrote-right")).toBeVisible();
  await expect(c.author.page.getByTestId("who-wrote-fooled")).toHaveText("كلهم عرفوك!");
  await host.getByTestId("host-advance").click();

  // Card 2: the author skips it before the reveal: no name, no points.
  c = await card(host, players);
  await c.others[0].page.getByTestId(`who-wrote-guess-${c.author.name}`).click();
  await c.author.page.getByTestId("who-wrote-veto").click();
  await expect(host.getByTestId("host-who-wrote")).toHaveAttribute("data-phase", "reveal");
  await expect(host.getByTestId("kassa-line")).toHaveText("اللي كتب هالجواب تخطّاه. بنكمل!");
  await expect(host.getByTestId("who-wrote-tv-card")).toHaveText("…");
  await expect(host.getByTestId("host-who-wrote")).not.toContainText(c.author.name === "هالة" ? "كتبها هالة" : `كتبها ${c.author.name}`);
  await host.getByTestId("host-advance").click();

  // Card 3: both guess wrong (+50 each to the author), then the author hides it; points stand.
  c = await card(host, players);
  await c.author.page.getByTestId("who-wrote-keep").click();
  await c.others[0].page.getByTestId(`who-wrote-guess-${c.others[1].name}`).click();
  await c.others[1].page.getByTestId(`who-wrote-guess-${c.others[0].name}`).click();
  total[c.author.name] += 100;
  await expect(host.getByTestId("kassa-line")).toContainText("وما حدا عرف!");
  await expect(c.author.page.getByTestId("who-wrote-fooled")).toHaveText("ما عرفك اثنين!");
  const poker = c.author.name;
  await c.author.page.getByTestId("who-wrote-hide").click();
  await expect(host.getByTestId("kassa-line")).toHaveText("هالجواب انخبّى بطلب اللي كتبه.");
  await expect(host.getByTestId("who-wrote-tv-card")).toHaveText("…");
  await host.getByTestId("host-advance").click();

  // Prompt 2: three cards, everyone guesses right.
  await expect(host.getByTestId("host-who-wrote")).toHaveAttribute("data-phase", "write_open");
  await writeAll(players, 2);
  for (let i = 0; i < 3; i++) {
    c = await card(host, players);
    await c.author.page.getByTestId("who-wrote-keep").click();
    for (const o of c.others) {
      await o.page.getByTestId(`who-wrote-guess-${c.author.name}`).click();
      total[o.name] += 100;
    }
    await expect(host.getByTestId("host-who-wrote")).toHaveAttribute("data-phase", "reveal");
    await host.getByTestId("host-advance").click();
  }

  await expect(host.getByTestId("host-who-wrote")).toHaveAttribute("data-phase", "final");
  for (const p of players) await expect(p.page.getByTestId("who-wrote-my-points")).toContainText(ar(total[p.name]));
  await expect(host.getByTestId("who-wrote-poker")).toContainText(poker);

  // Only the scores stay: the answers and guesses are gone.
  const room = (await db().from("rooms").select("id").eq("code", code).single()).data!;
  const gameRow = (await db().from("games").select("id").eq("room_id", room.id).eq("type", "who_wrote").single()).data!;
  expect((await db().from("who_wrote_entries").select("id").eq("game_id", gameRow.id)).data).toEqual([]);
  expect((await db().from("who_wrote_guesses").select("id").eq("game_id", gameRow.id)).data).toEqual([]);
  const { data: seats } = await db().from("room_players").select("display_name, scores(badges)").eq("room_id", room.id);
  const badges = (name: string) => (seats!.find((s) => s.display_name === name)!.scores as unknown as { badges: string[] }[])[0].badges;
  expect(badges(poker)).toContain("poker_face");

  await host.getByTestId("play-again").click();
  await expect(host.getByTestId("host-start")).toBeVisible();
});
