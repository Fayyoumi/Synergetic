import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/** "True or made up?": 1 TV + 3 phones, a full game against a live Supabase. */

test.skip(() => test.info().project.name !== "host-720p", "multi-device tests run once, on the host viewport");

const env = Object.fromEntries(
  readFileSync(path.join(__dirname, "../../.env.local"), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const db = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
type Fact = { text: string; answer: string };
const facts: Fact[] = JSON.parse(readFileSync(path.join(__dirname, "../../content/bluff.json"), "utf8"));
const ar = (n: number) => n.toLocaleString("en-US").replace(/,/g, "٬").replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]);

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

async function currentAnswer(host: Page): Promise<string> {
  const tv = (await host.getByTestId("bluff-tv-fact").textContent())!.replace(/\s+/g, " ").trim();
  const f = facts.find((x) => {
    const [a, b] = x.text.split("____");
    return tv.startsWith(a.trim()) && tv.endsWith(b.trim());
  });
  if (!f) throw new Error(`unknown fact: ${tv}`);
  return f.answer;
}

async function write(p: { page: Page }, text: string) {
  await p.page.getByTestId("bluff-input").fill(text);
  await p.page.getByTestId("bluff-send").click();
  // The last fake closes the writing at once, so that phone may go straight to picking.
  await expect(p.page.getByTestId("bluff-written").or(p.page.locator('[data-testid="phone-bluff"][data-phase="pick_open"]'))).toBeVisible();
}
const optionWith = (page: Page, text: string) => page.locator('[data-testid^="bluff-option-"]', { hasText: text }).first();

test("drafts never play; fakes fool people, the truth stays hidden until the reveal", async ({ page: host, browser }) => {
  test.slow();
  await db().from("bluff_facts").update({ status: "draft", source_url: null }).like("id", "bluff-%");

  await host.goto("/play/group");
  await host.getByTestId("create-bluff").click();
  await host.waitForURL(/\/host\/\d{4}$/);
  const code = (await host.getByTestId("room-code").textContent())!.trim();
  const [laila, karim, sara] = [await phone(browser, code, "ليلى"), await phone(browser, code, "كريم"), await phone(browser, code, "سارة")];
  await host.getByTestId("host-start").click();
  await expect(host.getByRole("alert").filter({ hasText: "ما في حقائق معتمدة" })).toBeVisible();

  // An admin approves the facts, each with a source.
  await db().from("bluff_facts").update({ status: "approved", source_url: "https://example.org/source" }).like("id", "bluff-%");
  await host.getByTestId("host-start").click();
  await expect(host.getByTestId("host-bluff")).toHaveAttribute("data-phase", "write_open");

  // Round 1: the real answer is refused as a fake.
  const answer = await currentAnswer(host);
  await laila.page.getByTestId("bluff-input").fill(answer);
  await laila.page.getByTestId("bluff-send").click();
  await expect(laila.page.getByTestId("bluff-error")).toContainText("هاد هو الجواب الصح نفسه");
  await write(laila, "كذبة ليلى");
  await expect(host.getByTestId("bluff-count")).toContainText("ألّف ١ من ٣");
  await write(karim, "كذبة كريم");
  await write(sara, "كذبة سارة");

  await expect(host.getByTestId("host-bluff")).toHaveAttribute("data-phase", "pick_open");
  // Nothing public says which option is real or who wrote what.
  const state = await sara.page.request.get(`/api/rooms/${code}/game`).then((r) => r.json());
  expect(state.game.result).toBeNull();
  expect(JSON.stringify(state)).not.toMatch(/"authors"|"truth"|"decoy"/);
  // Your own fake can't be picked.
  await expect(optionWith(laila.page, "كذبة ليلى")).toHaveAttribute("data-own", "true");
  await expect(optionWith(laila.page, "كذبة ليلى")).toBeDisabled();

  await optionWith(laila.page, answer).click();
  await expect(laila.page.getByText("اخترت!")).toBeVisible();
  await optionWith(karim.page, "كذبة ليلى").click();
  await optionWith(sara.page, "كذبة ليلى").click();

  await expect(host.getByTestId("host-bluff")).toHaveAttribute("data-phase", "reveal");
  const truthOpt = host.locator('[data-truth="true"]');
  await expect(truthOpt).toContainText(answer);
  await expect(truthOpt).toContainText("اختاره: ليلى");
  await expect(host.getByTestId("kassa-line")).toContainText("واللي عرفه: ليلى");
  await expect(laila.page.getByTestId("bluff-found")).toBeVisible();
  await expect(laila.page.getByTestId("bluff-you-fooled")).toContainText("ضحكت على اثنين!");
  await expect(karim.page.getByTestId("bluff-fooled")).toBeVisible();
  const totals: Record<string, number> = { ليلى: 400, كريم: 0, سارة: 0 };
  await host.getByTestId("host-advance").click();

  // Rounds 2–5: everyone finds the truth.
  for (let round = 1; round < 5; round++) {
    await expect(host.getByTestId("host-bluff")).toHaveAttribute("data-phase", "write_open");
    const a = await currentAnswer(host);
    for (const p of [laila, karim, sara]) await write(p, `تأليف ${p.name} ${round}`);
    await expect(host.getByTestId("host-bluff")).toHaveAttribute("data-phase", "pick_open");
    for (const p of [laila, karim, sara]) {
      await optionWith(p.page, a).click();
      totals[p.name] += 200;
    }
    await expect(host.getByTestId("host-bluff")).toHaveAttribute("data-phase", "reveal");
    await host.getByTestId("host-advance").click();
  }

  await expect(host.getByTestId("host-bluff")).toHaveAttribute("data-phase", "final");
  for (const p of [laila, karim, sara]) await expect(p.page.getByTestId("bluff-my-points")).toContainText(ar(totals[p.name]));
  await expect(host.getByTestId("bluff-best")).toContainText("ليلى");
  // Badges: everyone's first game and first group night; Laila also faked best and found the truth every round.
  const badgesOf = async (name: string) => {
    const { data } = await db().from("room_players").select("id, scores(badges)").eq("room_id", (await db().from("rooms").select("id").eq("code", code).single()).data!.id).eq("display_name", name).single();
    return (data!.scores as unknown as { badges: string[] }[])[0].badges;
  };
  expect(await badgesOf("ليلى")).toEqual(["first_round", "first_night", "truth_seeker", "best_faker"]);
  expect(await badgesOf("كريم")).toEqual(["first_round", "first_night"]);
  await host.getByTestId("play-again").click();
  await expect(host.getByTestId("host-start")).toBeVisible();
});
