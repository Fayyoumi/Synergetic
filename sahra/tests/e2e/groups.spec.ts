import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

/** Groups: make one, set the next gathering, invite by link, host the group's night, keep its titles. */

test.skip(() => test.info().project.name !== "host-720p", "the host side runs on the TV project");

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

async function phone(browser: import("@playwright/test").Browser) {
  const ctx: BrowserContext = await browser.newContext(PHONE);
  return { ctx, page: await ctx.newPage() };
}

async function joinRoom(page: Page, code: string, name: string) {
  await page.goto(`/join/${code}`);
  await page.getByLabel("اسمك").fill(name);
  const consent = page.getByTestId("consent");
  if (await consent.count()) await consent.check();
  await page.getByRole("button", { name: "ادخل السهرة" }).click();
  await expect(page.getByTestId("player-lobby")).toBeVisible();
}

test("a group from creation to its first night's title", async ({ browser, page: host }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  host.on("pageerror", (e) => errors.push(e.message));

  // The home screen invites you to make one.
  await host.goto("/");
  await host.getByTestId("make-group").click();
  await expect(host).toHaveURL(/\/groups$/);

  // Names are checked.
  await host.getByTestId("group-name").fill("   ");
  await expect(host.getByTestId("group-create")).toBeDisabled();
  await host.getByTestId("group-name").fill("شلة الجامعة");
  await host.getByTestId("group-create").click();
  await expect(host).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
  await expect(host.getByTestId("group-title")).toHaveText("شلة الجامعة");
  await expect(host.getByTestId("group-screen")).toContainText("عضو واحد");

  // The next gathering: never in the past.
  const pad = (n: number) => String(n).padStart(2, "0");
  // The input is read as Amman time (UTC+3).
  const local = (d: Date) => {
    const a = new Date(d.getTime() + 3 * 3_600_000);
    return `${a.getUTCFullYear()}-${pad(a.getUTCMonth() + 1)}-${pad(a.getUTCDate())}T${pad(a.getUTCHours())}:${pad(a.getUTCMinutes())}`;
  };
  await host.getByTestId("group-when").fill(local(new Date(Date.now() - 3_600_000)));
  await host.getByTestId("group-schedule").click();
  await expect(host.getByTestId("group-error")).toContainText("اختار وقت لسّا ما إجا");
  await host.getByTestId("group-when").fill(local(new Date(Date.now() + 3 * 86_400_000)));
  await host.getByTestId("group-schedule").click();
  await expect(host.getByTestId("group-error")).toHaveCount(0);
  await expect(host.getByTestId("group-next")).not.toContainText("ما في سهرة");

  // The home screen shows it.
  const groupUrl = host.url();
  const invite = (await host.getByTestId("group-invite").textContent())!.trim();
  expect(invite).toMatch(/\/groups\/join\/[0-9a-f]{32}$/);

  // The gathering as a calendar file (members only, linking to the group page, not the invite).
  const [ics] = await Promise.all([host.waitForEvent("download"), host.getByTestId("group-calendar").click()]);
  expect(ics.suggestedFilename()).toBe("sahra-gathering.ics");
  const cal = readFileSync((await ics.path())!, "utf8");
  expect(cal).toContain("BEGIN:VEVENT");
  expect(cal).toContain("SUMMARY:سهرة مع شلة الجامعة");
  expect(cal).toMatch(/DTSTART:\d{8}T\d{6}Z/);
  expect(cal).not.toContain("/groups/join/");
  const calCtx = await browser.newContext();
  const stranger = await calCtx.newPage();
  await stranger.goto("/");
  await expect
    .poll(async () => (await stranger.request.get(new URL(host.url()).pathname.replace(/^\/groups/, "/api/groups") + "/calendar")).status())
    .toBe(404);
  await calCtx.close();

  // A printable invite card: the name, the date and a QR to the same link, on one A4 sheet.
  await host.getByTestId("group-card-link").click();
  await expect(host).toHaveURL(/\/groups\/[0-9a-f-]{36}\/card$/);
  await expect(host.getByTestId("card-name")).toHaveText("شلة الجامعة");
  await expect(host.getByTestId("card-when")).toContainText("السهرة الجاية");
  await expect(host.getByTestId("card-url")).toHaveText(invite);
  await expect(host.getByTestId("card-qr").locator("svg")).toBeVisible();
  await host.emulateMedia({ media: "print" });
  await expect(host.getByTestId("card-print")).toBeHidden();
  const pdf = (await host.pdf({ format: "A4", printBackground: true })).toString("latin1");
  expect(pdf.match(/\/Type\s*\/Page[^s]/g)?.length).toBe(1);
  await host.emulateMedia({ media: "screen" });
  await host.goto(groupUrl);
  await host.goto("/");
  await expect(host.getByTestId("next-gathering")).toContainText("شلة الجامعة");
  // "Are you coming?" in one tap from the home card; the count follows.
  await expect(host.getByTestId("home-rsvp-count")).toHaveText("ما حدا أكّد لسّا إنه جاي");
  await host.getByTestId("home-rsvp-going").click();
  await expect(host.getByTestId("home-rsvp-count")).toHaveText("واحد أكّد إنه جاي");
  await expect(host.getByTestId("home-rsvp-going")).toHaveAttribute("aria-checked", "true");
  await expect(host.getByTestId("home-rsvp-going")).toContainText("جوابك");
  await host.getByTestId("home-rsvp-maybe").click();
  await expect(host.getByTestId("home-rsvp-count")).toHaveText("ما حدا أكّد لسّا إنه جاي");
  await host.reload();
  await expect(host.getByTestId("home-rsvp-maybe")).toHaveAttribute("aria-checked", "true");
  await expect(host.getByTestId("group-شلة الجامعة")).toBeVisible();

  // Rana joins by the invite link.
  const rana = await phone(browser);
  await rana.page.goto(invite);
  await expect(rana.page.getByTestId("group-invite-screen")).toContainText("شلة الجامعة");
  await rana.page.getByTestId("group-join").click();
  await expect(rana.page).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
  await expect(rana.page.getByTestId("group-screen")).toContainText("عضوين");
  // Members can't change the date or remove people.
  await expect(rana.page.getByTestId("group-when")).toHaveCount(0);
  await expect(rana.page.locator('[data-testid^="remove-member-"]')).toHaveCount(0);

  // No group nights yet: the leaderboard says so.
  await expect(rana.page.getByTestId("group-board-empty")).toBeVisible();
  // Who's coming? Rana says maybe, then coming; the host can't come. Everyone sees the counts.
  await expect(rana.page.getByTestId("rsvp-counts")).toContainText("ما حدا أكّد لسّا");
  await rana.page.getByTestId("rsvp-maybe").click();
  await expect(rana.page.getByTestId("rsvp-maybe")).toHaveAttribute("aria-checked", "true");
  await rana.page.getByTestId("rsvp-going").click();
  await expect(rana.page.getByTestId("rsvp-going")).toHaveAttribute("aria-checked", "true");
  await expect(rana.page.getByTestId("rsvp-maybe")).toHaveAttribute("aria-checked", "false");
  await host.goto(groupUrl);
  await host.getByTestId("rsvp-no").click();
  await expect(host.getByTestId("rsvp-counts")).toHaveText("واحد جاي · ولا يمكن · واحد مش جاي");
  await expect(host.getByTestId("group-members")).toContainText("جاي");
  await expect(host.getByTestId("group-members")).toContainText("مش جاي");
  // A new time (tonight, in 3 hours) means everyone answers again.
  await host.getByTestId("group-when").fill(local(new Date(Date.now() + 3 * 3_600_000)));
  await host.getByTestId("group-schedule").click();
  await expect(host.getByTestId("rsvp-counts")).toContainText("ما حدا أكّد لسّا");
  await expect(host.getByTestId("rsvp-no")).toHaveAttribute("aria-checked", "false");

  await rana.page.reload();
  await rana.page.getByTestId("rsvp-going").click();
  await expect(rana.page.getByTestId("rsvp-going")).toHaveAttribute("aria-checked", "true");

  // Before the night, Rana answers the secret prompts from the group page.
  await rana.page.getByTestId("group-prompts-link").click();
  await expect(rana.page.getByTestId("prompt-flow")).toBeVisible();
  await rana.page.locator("#secret-answer").fill("بنام وأنا بحكي");
  await rana.page.getByTestId("prompt-send").click();
  for (let i = 0; i < 10; i++) {
    const done = rana.page.getByTestId("prompts-done");
    const skip = rana.page.getByTestId("prompt-skip").and(rana.page.locator("button:enabled"));
    await expect(done.or(skip)).toBeVisible();
    if (await done.isVisible()) break;
    await skip.click();
    await expect(rana.page.getByTestId("prompt-skip").and(rana.page.locator("button:disabled"))).toHaveCount(0);
  }
  await expect(rana.page.getByTestId("prompts-done")).toContainText("أسرارك محفوظة لسهرة الجماعة الجاية");

  // The host hosts the group's night.
  await host.goto("/play/group");
  await host.getByTestId("create-who_among_us").click();
  await host.waitForURL(/\/host\/\d{4}$/);
  const code = (await host.getByTestId("room-code").textContent())!.trim();
  const groupId = groupUrl.split("/").pop()!;
  await host.getByTestId("host-group").selectOption(groupId);
  await expect(host.getByTestId("host-group")).toHaveValue(groupId);
  // Tonight is the group's night: the TV shows who said yes and hasn't joined yet.
  await expect(host.getByTestId("host-expected")).toContainText("لسّا ما وصلوا");
  await expect(host.getByTestId("expected-person")).toHaveCount(1);
  await expect(host.getByTestId("expected-counts")).toContainText("ما حدا من اللي أكّدوا وصل لسّا");

  const omar = await phone(browser);
  const lina = await phone(browser);
  await joinRoom(rana.page, code, "Rana");
  await expect(host.getByTestId("host-expected")).toContainText("كل اللي قالوا جايين وصلوا");
  await expect(host.getByTestId("expected-person")).toHaveCount(0);
  await expect(host.getByTestId("expected-counts")).toContainText("واحد من اللي أكّدوا وصل");
  await joinRoom(omar.page, code, "Omar");
  await joinRoom(lina.page, code, "Lina");
  // Phones see whose night it is; Omar joins the group in one tap, Lina doesn't.
  await expect(rana.page.getByTestId("room-group")).toContainText("إنت بجماعة شلة الجامعة");
  await expect(lina.page.getByTestId("room-group")).toContainText("هالسهرة لجماعة شلة الجامعة");
  await omar.page.getByTestId("room-group-join").click();
  await expect(omar.page.getByTestId("room-group")).toContainText("إنت بجماعة شلة الجامعة");

  // A round of "Who among us?": Omar gets the title.
  await expect(host.getByTestId("seat-Lina")).toBeVisible();
  await host.getByTestId("host-start").click();
  await expect(host.getByTestId("host-who")).toHaveAttribute("data-phase", "prompts_collect");
  // Rana's early answers came with her: she's already done; the others start from zero.
  await expect(host.getByTestId("prompt-progress-Rana")).toHaveText(/^(.) من \1$/);
  await expect(host.getByTestId("prompt-progress-Omar")).toHaveText(/^٠ من /);
  await expect(rana.page.getByTestId("prompts-done")).toBeVisible();
  await host.getByTestId("host-open-voting").click();
  await expect(host.getByTestId("host-who")).toHaveAttribute("data-phase", "vote_open");
  await rana.page.getByTestId("vote-Omar").click();
  await lina.page.getByTestId("vote-Omar").click();
  await omar.page.getByTestId("vote-Rana").click();
  await expect(host.getByTestId("host-who")).toHaveAttribute("data-phase", "reveal");

  // After the night, Rana keeps her secret in the group's memories (only she sees it until then).
  await rana.page.goto(`/night/${code}`);
  await expect(rana.page.getByTestId("my-secrets")).toContainText("بنام وأنا بحكي");
  await rana.page.getByTestId("secret-keep").click();
  await expect(rana.page.getByTestId("my-secrets")).toContainText("محفوظ بذاكرة الجماعة");
  // Everyone who was there can rate the night (once; sending again updates it).
  await rana.page.getByTestId("rate-great").click();
  await rana.page.getByTestId("feedback-comment").fill("أحلى سهرة مع الشلة");
  await rana.page.getByTestId("feedback-send").click();
  await expect(rana.page.getByTestId("feedback-thanks")).toBeVisible();
  await rana.page.reload();
  await expect(rana.page.getByTestId("rate-great")).toHaveAttribute("aria-checked", "true");
  await expect(rana.page.getByTestId("feedback-comment")).toHaveValue("أحلى سهرة مع الشلة");
  // Lina isn't in the group: no secrets section for her.
  await lina.page.goto(`/night/${code}`);
  await expect(lina.page.getByTestId("night-page")).toBeVisible();
  await expect(lina.page.getByTestId("my-secrets")).toHaveCount(0);
  await lina.page.getByTestId("rate-meh").click();
  await lina.page.getByTestId("feedback-send").click();
  await expect(lina.page.getByTestId("feedback-thanks")).toBeVisible();
  // Someone who wasn't there can't rate it.
  const outsider = await (await browser.newContext()).newPage();
  await outsider.goto("/");
  // (Wait for the guest sign-in first: before it, the answer is 401.)
  await expect
    .poll(async () => (await outsider.request.post(`/api/rooms/${code}/feedback`, { data: { rating: "meh" } })).status())
    .toBe(403);

  // The title is in the group's history, for its members.
  await host.goto(groupUrl);
  await expect(host.getByTestId("group-titles")).toContainText("Omar");
  // The group's leaderboard: Omar's title puts him first; nobody has finished a game yet.
  await expect(host.getByTestId("board-Omar")).toHaveAttribute("data-rank", "1");
  await expect(host.getByTestId("board-Omar")).toContainText("لقب واحد");
  await expect(host.getByTestId("board-Omar")).toContainText("ولا لعبة");
  await expect(host.getByTestId("group-memories")).toContainText("بنام وأنا بحكي");
  await expect(host.getByTestId("group-memories")).toContainText("Rana");
  await expect(host.getByTestId("group-screen")).toContainText("٣ أعضاء");
  await expect(host.getByTestId("group-screen")).toContainText("سهرة واحدة");
  // Not for people outside it.
  await lina.page.goto(groupUrl);
  await expect(lina.page.getByTestId("group-missing")).toBeVisible();

  // The admin removes Omar; Rana leaves.
  await host.getByTestId("remove-member-Omar").click();
  await expect(host.getByTestId("group-screen")).toContainText("عضوين");
  await rana.page.goto(groupUrl);
  await rana.page.getByTestId("group-leave").click();
  await rana.page.getByTestId("group-leave-confirm").click();
  await expect(rana.page).toHaveURL(/\/groups$/);
  await expect(rana.page.getByTestId("groups-screen")).toContainText("لسّا ما عندك جماعات");
  // Her kept secret left with her.
  await host.reload();
  await expect(host.getByTestId("group-screen")).toContainText("لسّا ما حدا خلّى سرّ");

  // The admin deletes the group.
  await host.goto(groupUrl);
  await host.getByTestId("group-delete").click();
  await host.getByTestId("group-delete-confirm").click();
  await expect(host).toHaveURL(/\/groups$/);
  await expect(host.getByTestId("groups-screen")).toContainText("لسّا ما عندك جماعات");
  expect(errors).toEqual([]);
  for (const p of [rana, omar, lina]) await p.ctx.close();
});
