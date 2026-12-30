import { expect, test, type Browser } from "@playwright/test";

/**
 * The host's phone remote: the TV shows a one-time pairing QR; the host's phone runs the
 * game flow (start, next, back to the lobby) and the TV follows. A used code is refused.
 */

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

test("the host's phone remote runs team trivia from the couch", async ({ page: host, browser }) => {
  test.slow();
  await host.goto("/play/group");
  await host.getByTestId("create-trivia_team").click();
  await host.waitForURL(/\/host\/\d{4}$/);
  const code = (await host.getByTestId("room-code").textContent())!.trim();
  await host.getByRole("button", { name: "٥ أسئلة", exact: true }).click();
  const a = await phone(browser, code, "ليلى");
  const b = await phone(browser, code, "كريم");

  await host.getByTestId("remote-open").click();
  const qr = host.getByTestId("remote-qr");
  await expect(qr).toBeVisible();
  const token = (await qr.getAttribute("data-token"))!;
  expect(token).toMatch(/^[0-9a-f]{32}$/);

  const rctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const remote = await rctx.newPage();
  await remote.goto(`/remote/${code}?t=${token}`);
  await expect(remote.getByTestId("remote")).toHaveAttribute("data-phase", "lobby");
  await expect(host.getByTestId("remote-paired")).toBeVisible();
  await expect(qr).toHaveCount(0);
  expect(new URL(remote.url()).search).toBe("");

  // The code works only once.
  const other = await browser.newContext();
  const thief = await other.newPage();
  await thief.goto(`/remote/${code}?t=${token}`);
  await expect(thief.getByTestId("remote-error")).toBeVisible();
  await other.close();

  // Start from the phone: the TV and the players follow.
  await remote.getByTestId("remote-start").click();
  await expect(host.getByTestId("host-question")).toBeVisible();
  await expect(remote.getByTestId("remote-wait")).toBeVisible();
  await a.page.getByTestId("phone-option-0").click();
  await b.page.getByTestId("phone-option-1").click();
  await expect(remote.getByTestId("remote")).toHaveAttribute("data-phase", "reveal");
  await remote.getByTestId("remote-advance").click();
  await expect(host.getByTestId("room-phase")).toHaveAttribute("data-phase", "scoreboard");
  await expect(remote.getByTestId("remote")).toHaveAttribute("data-phase", "scoreboard");

  // A reload keeps the pairing (by account, the code is gone).
  await remote.reload();
  await expect(remote.getByTestId("remote")).toHaveAttribute("data-phase", "scoreboard");

  // The TV disconnects it: the phone is told and loses control.
  const stop = await host.evaluate(
    (c) => fetch(`/api/rooms/${c}/host`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "remote_stop" }) }).then((r) => r.json()),
    code,
  );
  expect(stop.room.remotePaired).toBe(false);
  await expect(remote.getByTestId("remote-error")).toBeVisible();
  await a.ctx.close();
  await b.ctx.close();
  await rctx.close();
});
