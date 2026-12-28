import { expect, test, type Browser, type Page } from "@playwright/test";

/** Mafia: 1 TV + 5 phones, a full game against a live Supabase. Roles are dealt at random, so the test reads them. */

test.skip(() => test.info().project.name !== "host-720p", "multi-device tests run once, on the host viewport");

type Phone = { page: Page; name: string; role?: string };

async function phone(browser: Browser, code: string, name: string): Promise<Phone> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(`/join/${code}`);
  await page.getByLabel("اسمك").fill(name);
  await page.getByTestId("consent").check();
  await page.getByRole("button", { name: "ادخل السهرة" }).click();
  await expect(page.getByTestId("player-lobby")).toBeVisible();
  return { page, name };
}

const NAMES = ["ليلى", "كريم", "سارة", "عمر", "رنا"];

test("roles stay secret, the Mukhtar saves, the Hakim finds, the village wins", async ({ page: host, browser }) => {
  test.slow();
  await host.goto("/play/group");
  await host.getByTestId("create-mafia").click();
  await host.waitForURL(/\/host\/\d{4}$/);
  const code = (await host.getByTestId("room-code").textContent())!.trim();

  const phones: Phone[] = [];
  for (const n of NAMES.slice(0, 4)) phones.push(await phone(browser, code, n));
  // Four players aren't enough.
  await expect(host.getByTestId("mafia-need")).toBeVisible();
  await expect(host.getByTestId("host-start")).toBeDisabled();
  phones.push(await phone(browser, code, NAMES[4]));
  await expect(host.getByTestId("host-start")).toBeEnabled();
  await host.getByTestId("host-start").click();
  await expect(host.getByTestId("host-mafia")).toHaveAttribute("data-phase", "roles");

  // Each phone reveals its own role; the public state never names one.
  for (const p of phones) {
    await p.page.getByTestId("reveal-role").click();
    p.role = (await p.page.getByTestId("role-card").getAttribute("data-role"))!;
  }
  const roles = phones.map((p) => p.role).sort();
  expect(roles).toEqual(["hakim", "mafia", "mukhtar", "villager", "villager"]);
  const state = await phones[0].page.request.get(`/api/rooms/${code}/game`).then((r) => r.text());
  for (const r of ["mafia\"", "mukhtar", "hakim"]) expect(state).not.toContain(`"role":"${r}`);
  expect(state).not.toContain('"roles":{'); // the seat -> role map never leaves the server
  expect(state).not.toContain('"notes"');
  const by = (role: string) => phones.find((p) => p.role === role)!;
  const mafia = by("mafia");
  const mukhtar = by("mukhtar");
  const hakim = by("hakim");
  const villager = phones.find((p) => p.role === "villager")!;
  // The secret route only tells you your own role.
  const mine = await villager.page.request.get(`/api/rooms/${code}/secret`).then((r) => r.json());
  expect(mine.secret).toMatchObject({ kind: "mafia_role", role: "villager", partners: [] });
  // The TV shows how many of each role there are, but never whose role is whose.
  for (const r of ["المافيا", "المختار", "الحكيم"]) await expect(host.getByTestId("mafia-roster")).not.toContainText(r);
  for (const p of phones) await p.page.getByTestId("hide-role").click();

  // Night 1: the Mafia go for a villager, the Mukhtar guards the same one, the Hakim asks about the Mafia.
  await expect(host.getByTestId("host-mafia")).toHaveAttribute("data-phase", "night");
  await expect(host.getByTestId("kassa-line")).toBeVisible();
  const pick = async (p: Phone, target: string | null) => {
    await p.page.getByTestId(`pick-${target ?? "none"}`).click();
    await p.page.getByTestId("pick-confirm").click();
    // The last choice ends the night at once, so that phone may go straight to the morning.
    await expect(p.page.getByTestId("mafia-chosen").or(p.page.locator('[data-testid="phone-mafia"][data-phase="morning"]'))).toBeVisible();
  };
  // The Mafia can't pick themselves (the option isn't there; the API refuses it too).
  await expect(mafia.page.getByTestId(`pick-${mafia.name}`)).toHaveCount(0);
  const seatOf = async (p: Phone) => (await p.page.request.get(`/api/rooms/${code}`).then((r) => r.json())).room.mySeatId as string;
  const self = await mafia.page.request
    .post(`/api/rooms/${code}/act`, { data: { phase: "night", round: 1, target: await seatOf(mafia) } })
    .then((r) => r.json());
  expect(self.ok).toBe(false);
  await pick(mafia, villager.name);
  await pick(mukhtar, villager.name);
  await pick(hakim, mafia.name);
  await expect(host.getByTestId("mafia-acted")).toContainText("٣ من ٥");
  for (const p of phones.filter((x) => x.role === "villager")) await pick(p, null);

  // Morning: saved. The Hakim learns the truth on their phone only.
  await expect(host.getByTestId("host-mafia")).toHaveAttribute("data-phase", "morning");
  await expect(host.getByTestId("mafia-outcome")).toContainText("صباح الخير يا حارة!");
  await expect(host.getByTestId("mafia-outcome")).toContainText(villager.name);
  await expect(hakim.page.getByTestId("mafia-note")).toContainText(`${mafia.name} من المافيا!`);
  await expect(villager.page.getByTestId("mafia-note")).toHaveCount(0);

  // Day 1: everyone votes the Mafia out (the Mafia votes for someone else).
  await host.getByTestId("host-to-day").click();
  for (const p of phones) {
    await expect(p.page.getByTestId("phone-mafia")).toHaveAttribute("data-phase", "day");
    await expect(p.page.getByTestId(`vote-${p.name}`)).toHaveCount(0); // no self-votes
    await p.page.getByTestId(`vote-${p === mafia ? villager.name : mafia.name}`).click();
    await p.page.getByTestId("vote-confirm").click();
  }

  // Final: the village wins; roles are shown to everyone; points add up.
  await expect(host.getByTestId("host-mafia")).toHaveAttribute("data-phase", "final");
  await expect(host.getByTestId("mafia-outcome")).toContainText("الحارة ربحت!");
  await expect(host.getByTestId("mafia-final-roles")).toContainText("المافيا");
  // Mukhtar: survived (100) + protected (150) + voted right (100) + village won (200) = 550.
  await expect(mukhtar.page.getByTestId("points-log")).toContainText(`حميت ${villager.name} من المافيا`);
  await expect(mukhtar.page.getByTestId("mafia-total")).toHaveText("٥٥٠");
  // Hakim: survived + found the Mafia (150) + vote + win = 550.
  await expect(hakim.page.getByTestId("mafia-total")).toHaveText("٥٥٠");
  // Mafia: survived the night (100), lost.
  await expect(mafia.page.getByTestId("mafia-total")).toHaveText("١٠٠");

  // Another round goes back to the lobby.
  await host.getByTestId("host-again").click();
  await expect(host.getByTestId("host-start")).toBeVisible();
});
