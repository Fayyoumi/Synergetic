import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * The shop against the local Supabase: spending free tokens on cosmetics, the rules on
 * the server, and buying a token pack through the test payment provider (adults with
 * an account only). Needs PAYMENTS_PROVIDER=test (scripts/local-env.sh sets it).
 */

test.skip(() => test.info().project.name !== "phone", "shop flows run once, on the phone project");

const env = Object.fromEntries(
  readFileSync(path.join(__dirname, "../../.env.local"), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const db = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const MAILPIT = "http://127.0.0.1:54324";

async function meId(page: Page): Promise<string> {
  return (await (await page.request.get("/api/me")).json()).profile.id;
}
async function give(id: string, tokens: number) {
  const { error } = await db().rpc("wallet_grant", { p_profile: id, p_tokens: tokens, p_reason: "grant", p_ref: `e2e-${Date.now()}-${Math.random()}` });
  expect(error).toBeNull();
}
const balance = (page: Page) => page.getByTestId("shop-balance");

test("a guest spends free tokens on cosmetics; the server enforces prices and ownership", async ({ page }) => {
  await page.goto("/shop");
  await expect(balance(page)).toHaveAttribute("data-value", "0");
  // Guests can't pay real money: they're asked to save their progress first.
  await expect(page.getByTestId("money-note")).toHaveAttribute("data-reason", "needs_account");
  await expect(page.getByTestId("order-glass")).toBeDisabled();
  const id = await meId(page);

  // Not enough tokens: told so, nothing bought.
  await page.getByTestId("buy-frame_gold").click();
  await expect(page.getByTestId("shop-status")).toContainText("رصيدك ما بكفي");

  await give(id, 450);
  await page.reload();
  await expect(balance(page)).toHaveAttribute("data-value", "450");

  // Buy the gold frame (with a confirmation), then wear it.
  await page.getByTestId("buy-frame_gold").click();
  await expect(page.getByTestId("confirm-dialog")).toContainText("١٥٠");
  await page.getByTestId("confirm-buy").click();
  await expect(page.getByTestId("shop-status")).toContainText("صار عندك «إطار ذهبي»");
  await expect(balance(page)).toHaveAttribute("data-value", "300");
  await page.getByTestId("use-frame_gold").click();
  await expect(page.getByTestId("takeoff-frame_gold")).toBeVisible();

  // Buy the Jordanian sticker pack too.
  await page.getByTestId("buy-stickers_jordan").click();
  await page.getByTestId("confirm-buy").click();
  await expect(balance(page)).toHaveAttribute("data-value", "0");
  await expect(page.getByTestId("item-stickers_jordan")).toHaveAttribute("data-owned", "true");

  // Home shows the frame and the balance.
  await page.goto("/");
  await expect(page.getByTestId("framed-avatar")).toHaveAttribute("data-frame", "frame_gold");
  await expect(page.getByTestId("token-balance")).toContainText("٠");

  // The server refuses: buying twice, buying without tokens, wearing what you don't own, unknown items.
  const post = (data: object) => page.request.post("/api/shop", { data });
  expect((await post({ action: "buy", item: "frame_gold" })).status()).toBe(409);
  expect((await post({ action: "buy", item: "theme_gold" })).status()).toBe(402);
  expect((await post({ action: "equip", slot: "outfit", item: "outfit_cap" })).status()).toBe(403);
  expect((await post({ action: "equip", slot: "outfit", item: "frame_gold" })).status()).toBe(400);
  expect((await post({ action: "buy", item: "golden-goose" })).status()).toBe(404);
  expect((await post({ action: "order", pack: "glass", locale: "ar" })).status()).toBe(403);

  // Two quick taps on the same item spend the tokens once.
  await give(id, 300);
  const [a, b] = await Promise.all([post({ action: "buy", item: "outfit_cap" }), post({ action: "buy", item: "outfit_cap" })]);
  expect([a.status(), b.status()].sort()).toEqual([200, 409]);
  const after = (await (await page.request.get("/api/shop")).json()).shop;
  expect(after.tokens).toBe(0);

  // Wearing the cap shows on Kassa at home.
  expect((await post({ action: "equip", slot: "outfit", item: "outfit_cap" })).status()).toBe(200);
  await page.goto("/");
  await expect(page.locator('svg[data-outfit="outfit_cap"]').first()).toBeVisible();
});

test("free tokens are credited once for levels reached", async ({ page }) => {
  await page.goto("/shop");
  await expect(balance(page)).toHaveAttribute("data-value", "0");
  const id = await meId(page);
  // Level 3 needs 100 + 150 XP: rewards for levels 2 and 3.
  await db().from("profiles").update({ total_xp: 260 }).eq("id", id);
  await page.reload();
  await expect(page.getByTestId("earned-now")).toContainText("+٥٠");
  await expect(balance(page)).toHaveAttribute("data-value", "50");
  await page.reload();
  await expect(balance(page)).toHaveAttribute("data-value", "50");
  await expect(page.getByTestId("earned-now")).toHaveCount(0);
});

async function mailpitUp(): Promise<boolean> {
  try {
    return (await fetch(`${MAILPIT}/api/v1/messages?limit=1`)).ok;
  } catch {
    return false;
  }
}
async function linkFor(to: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)).json();
    const msg = (list.messages ?? [])[0];
    if (msg) {
      const full = await (await fetch(`${MAILPIT}/api/v1/message/${msg.ID}`)).json();
      const link = (full.Text as string).match(/https?:\/\/\S+/)?.[0];
      if (link) return link.replace(/&amp;/g, "&");
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no email for ${to}`);
}

test("an adult with an account buys a token pack through the test checkout; under-18s can't", async ({ page }) => {
  test.skip(!(await mailpitUp()), "needs the local mail catcher (npm run db:start)");
  test.setTimeout(90_000);
  const email = `buyer-${Date.now()}@example.com`;
  const { data: created, error } = await db().auth.admin.createUser({ email, email_confirm: true });
  expect(error).toBeNull();
  await db().from("profiles").update({ birth_year: 1990 }).eq("id", created.user!.id);

  await page.goto("/login");
  await page.getByTestId("mode-signin").click();
  await page.getByTestId("email-input").fill(email);
  await page.getByTestId("send-link").click();
  await expect(page.getByTestId("link-sent")).toBeVisible();
  await page.goto(await linkFor(email));
  await page.waitForURL((u) => u.pathname.endsWith("/profile"));

  await page.goto("/shop");
  await expect(page.getByTestId("money-note")).toHaveCount(0);
  await expect(page.getByText("وضع التجربة: ما في دفع حقيقي").first()).toBeVisible();
  await page.getByTestId("order-glass").click();
  await page.waitForURL(/\/shop\/checkout\/[0-9a-f-]+$/);
  const orderId = page.url().split("/").pop()!;
  await expect(page.getByTestId("checkout-total")).toContainText("٤٫٩٩ د.أ");
  await page.getByTestId("test-pay").click();
  await expect(page.getByTestId("checkout-result")).toHaveAttribute("data-outcome", "paid");
  await expect(page.getByTestId("checkout-result")).toContainText("٥٥٠");

  // Paying the same order again credits nothing.
  const replay = await page.request.post("/api/shop", { data: { action: "test_pay", order: orderId, outcome: "paid" } });
  expect((await replay.json()).shop.tokens).toBe(550);
  const { data: order } = await db().from("shop_orders").select("status, price_fils, tokens").eq("id", orderId).single();
  expect(order).toEqual({ status: "paid", price_fils: 4990, tokens: 550 });

  // A cancelled order adds nothing.
  await page.goto("/shop");
  await page.getByTestId("order-handful").click();
  await page.waitForURL(/\/shop\/checkout\//);
  await page.getByTestId("test-cancel").click();
  await expect(page.getByTestId("checkout-result")).toHaveAttribute("data-outcome", "cancelled");
  expect((await (await page.request.get("/api/shop")).json()).shop.tokens).toBe(550);

  // Under 18: no real-money purchases, even straight through the API.
  await db().from("profiles").update({ birth_year: new Date().getFullYear() - 14 }).eq("id", created.user!.id);
  await page.goto("/shop");
  await expect(page.getByTestId("money-note")).toHaveAttribute("data-reason", "minor");
  await expect(page.getByTestId("order-handful")).toBeDisabled();
  const refused = await page.request.post("/api/shop", { data: { action: "order", pack: "handful", locale: "ar" } });
  expect(refused.status()).toBe(403);
  expect((await refused.json()).error).toBe("minor");
  // ...but they can still spend the tokens they have.
  await page.getByTestId("buy-theme_gold").click();
  await page.getByTestId("confirm-buy").click();
  await expect(balance(page)).toHaveAttribute("data-value", "50");

  // Wearing the gold lights theme: the host's TV screen shows them.
  await page.getByTestId("use-theme_gold").click();
  await expect(page.getByTestId("takeoff-theme_gold")).toBeVisible();
  await page.goto("/play/group");
  await page.getByTestId("create-trivia_team").click();
  await page.waitForURL(/\/host\/\d{4}$/);
  await expect(page.locator('svg[data-palette="gold"]').first()).toBeVisible();
});
