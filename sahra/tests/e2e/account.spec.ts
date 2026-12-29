import { expect, test, type Page } from "@playwright/test";

/**
 * Accounts against the local Supabase + its mail catcher (Mailpit on :54324):
 * a guest plays, saves their progress with an email (same player, same XP), signs out,
 * then signs back in to the account from a fresh browser.
 */

const MAILPIT = "http://127.0.0.1:54324";

test.skip(() => test.info().project.name !== "phone", "account flow runs once, on the phone project");

async function mailpitUp(): Promise<boolean> {
  try {
    return (await fetch(`${MAILPIT}/api/v1/messages?limit=1`)).ok;
  } catch {
    return false;
  }
}

/** Waits for the newest email to `to` and returns the first link in it. */
async function linkFor(to: string, subject: RegExp): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)).json();
    const msg = (list.messages ?? []).find((m: { Subject: string }) => subject.test(m.Subject));
    if (msg) {
      const full = await (await fetch(`${MAILPIT}/api/v1/message/${msg.ID}`)).json();
      const link = (full.Text as string).match(/https?:\/\/\S+/)?.[0];
      if (link) return link.replace(/&amp;/g, "&");
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no email for ${to}`);
}

async function me(page: Page) {
  return (await (await page.request.get("/api/me")).json()).profile as { id: string; isGuest: boolean; email: string | null; totalXp: number };
}

test("a guest saves their progress with an email, signs out and signs back in", async ({ page, browser }) => {
  test.skip(!(await mailpitUp()), "needs the local mail catcher (npm run db:start)");
  test.setTimeout(90_000);

  // Start a solo round as a guest, so this player has history to keep.
  await page.goto("/play/trivia");
  await page.getByRole("button", { name: "يلا نبدأ!" }).click();
  await page.getByTestId("option-0").click();
  await expect(page.getByTestId("reveal-card")).toBeVisible();
  const guest = await me(page);
  expect(guest.isGuest).toBe(true);

  // Home nudges guests to save.
  await page.goto("/");
  await expect(page.getByTestId("save-progress")).toBeVisible();
  await page.getByTestId("save-progress").click();
  await expect(page).toHaveURL(/\/login$/);

  const email = `player-${Date.now()}@example.com`;
  await page.getByTestId("email-input").fill(email);
  await page.getByTestId("send-link").click();
  await expect(page.getByTestId("link-sent")).toContainText(email);

  // Open the confirmation link in the same browser: lands on the profile, now a saved account.
  await page.goto(await linkFor(email, /confirm/i));
  await page.waitForURL((u) => u.pathname.endsWith("/profile"));
  await expect(page.getByTestId("profile-manage-account")).toBeVisible();
  const saved = await me(page);
  expect(saved.id).toBe(guest.id); // same player: nothing lost
  expect(saved.isGuest).toBe(false);
  expect(saved.email).toBe(email);
  expect(saved.totalXp).toBe(guest.totalXp);

  // Sign out: back to a fresh guest.
  await page.goto("/login");
  await expect(page.getByTestId("account-email")).toHaveText(email);
  await page.getByTestId("sign-out").click();
  await page.waitForURL((u) => u.pathname === "/");
  await expect(page.getByTestId("save-progress")).toBeVisible();
  // The fresh guest session may still be starting: wait for it.
  await expect.poll(async () => (await me(page))?.id, { timeout: 10_000 }).toEqual(expect.any(String));
  expect((await me(page)).id).not.toBe(guest.id);

  // A new browser signs in to the same account with a one-time link.
  const other = await (await browser.newContext()).newPage();
  await other.goto("/login");
  await other.getByTestId("mode-signin").click();
  await other.getByTestId("email-input").fill(email);
  await other.getByTestId("send-link").click();
  await expect(other.getByTestId("link-sent")).toBeVisible();
  await other.goto(await linkFor(email, /magic|sign|log/i));
  await other.waitForURL((u) => u.pathname.endsWith("/profile"));
  const back = await me(other);
  expect(back.id).toBe(guest.id);
  expect(back.totalXp).toBe(guest.totalXp);
});

test("saving with an email that already has an account offers to sign in instead", async ({ page }) => {
  test.skip(!(await mailpitUp()), "needs the local mail catcher (npm run db:start)");
  const email = `taken-${Date.now()}@example.com`;
  // First browser claims the email.
  await page.goto("/login");
  await page.getByTestId("email-input").fill(email);
  await page.getByTestId("send-link").click();
  await page.goto(await linkFor(email, /confirm/i));
  await page.waitForURL((u) => u.pathname.endsWith("/profile"));

  // A different guest tries the same email.
  await page.context().clearCookies();
  await page.goto("/login");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByTestId("email-input").fill(email);
  await page.getByTestId("send-link").click();
  await expect(page.getByText("هالإيميل إله حساب من قبل.")).toBeVisible();
  await page.getByTestId("switch-signin").click();
  await expect(page.getByTestId("mode-signin")).toHaveAttribute("aria-selected", "true");
});
