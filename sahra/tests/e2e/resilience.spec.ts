import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * A refresh never loses the night: for every room game, the TV and a phone reload in the
 * middle of the first phase, come back to the same phase, and the game carries on.
 */

test.skip(() => test.info().project.name !== "host-720p", "the host side runs on the TV project");
test.describe.configure({ mode: "serial" });

const env = Object.fromEntries(
  readFileSync(path.join(__dirname, "../../.env.local"), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const db = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const NAMES = ["Rana", "Omar", "Lina", "Sami", "Dana"];

type Phone = { ctx: BrowserContext; page: Page; name: string; errors: string[] };
const phase = (page: Page) => page.getByTestId("room-phase");
const errorsOf = (page: Page) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && !/404 \(Not Found\)/.test(m.text()) && errors.push(m.text().slice(0, 160)));
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
  return errors;
};

/** The first move of each game, made after the reloads, and the phase it leads to. */
const MOVES: Record<string, { next: RegExp; move: (host: Page, phones: Phone[]) => Promise<void> }> = {
  trivia_team: {
    next: /^reveal$/,
    move: async (_h, phones) => {
      for (const p of phones) await p.page.getByTestId("phone-option-0").click();
    },
  },
  charades: {
    next: /^turn_active$/,
    move: async (_h, phones) => {
      for (const p of phones) {
        const begin = p.page.getByTestId("phone-begin");
        if (await begin.count()) {
          await begin.click();
          // The actor's private word comes back after a reload too.
          await expect(p.page.getByTestId("secret-word")).not.toBeEmpty();
          return;
        }
      }
      throw new Error("no actor phone showed the begin button");
    },
  },
  who_among_us: {
    next: /^vote_open$/,
    move: async (host) => host.getByTestId("host-open-voting").click(),
  },
  mafia: {
    next: /^night$/,
    move: async (_h, phones) => {
      for (const p of phones) {
        await p.page.getByTestId("reveal-role").click();
        await expect(p.page.getByTestId("role-card")).toHaveAttribute("data-role", /.+/);
        await p.page.getByTestId("hide-role").click();
      }
    },
  },
  know_me: {
    next: /^reveal$/,
    move: async (_h, phones) => {
      for (const p of phones) await p.page.getByTestId("knowme-option-0").click();
    },
  },
  bluff: {
    next: /^pick_open$/,
    move: async (_h, phones) => {
      for (const p of phones) {
        await p.page.getByTestId("bluff-input").fill(`fake by ${p.name}`);
        await p.page.getByTestId("bluff-send").click();
      }
    },
  },
  who_wrote: {
    next: /^guess_open$/,
    move: async (_h, phones) => {
      for (const p of phones) {
        await p.page.getByTestId("who-wrote-input").fill(`written by ${p.name}`);
        await p.page.getByTestId("who-wrote-send").click();
      }
    },
  },
};

async function approveDrafts(on: boolean) {
  const status = on ? "approved" : "draft";
  await db().from("knowme_questions").update({ status }).eq("lang", "ar");
  await db().from("bluff_facts").update({ status, source_url: on ? "https://example.org/fact" : null }).eq("lang", "ar");
}

test("every room game survives the TV and a phone reloading mid-phase", async ({ browser, page: host }) => {
  test.setTimeout(300_000);
  const hostErrors = errorsOf(host);
  await approveDrafts(true);
  const phones: Phone[] = [];
  try {
    for (const name of NAMES) {
      const ctx = await browser.newContext(PHONE);
      const page = await ctx.newPage();
      phones.push({ ctx, page, name, errors: errorsOf(page) });
    }
    let first = true;
    for (const [game, { next, move }] of Object.entries(MOVES)) {
      await test.step(game, async () => {
        await host.goto("/play/group");
        await host.getByTestId(`create-${game}`).click();
        await host.waitForURL(/\/host\/\d{4}$/);
        const code = (await host.getByTestId("room-code").textContent())!.trim();
        for (const p of phones) {
          await p.page.goto(`/join/${code}`);
          await p.page.getByLabel("اسمك").fill(p.name);
          if (first) await p.page.getByTestId("consent").check();
          await p.page.getByRole("button", { name: "ادخل السهرة" }).click();
          await expect(p.page.getByTestId("player-lobby")).toBeVisible();
        }
        first = false;
        await expect(host.getByTestId(`seat-${NAMES.at(-1)}`)).toBeVisible();
        await host.getByTestId("host-start").click();
        await expect(phase(host)).toHaveAttribute("data-kind", game);
        const p0 = (await phase(host).getAttribute("data-phase"))!;
        for (const p of phones) await expect(phase(p.page)).toHaveAttribute("data-phase", p0);

        // The TV reloads: same game, same phase; phones see the host drop and come back.
        await host.reload();
        await expect(phase(host)).toHaveAttribute("data-kind", game);
        await expect(phase(host)).toHaveAttribute("data-phase", p0);
        await expect(phones[1].page.getByTestId("host-status")).toHaveAttribute("data-status", "active", { timeout: 15_000 });
        // A phone reloads: back in the same game and phase.
        await phones[0].page.reload();
        await expect(phase(phones[0].page)).toHaveAttribute("data-phase", p0);

        // A phone closes the tab and opens the link again: straight back in, no form.
        await phones[2].page.close();
        phones[2].page = await phones[2].ctx.newPage();
        phones[2].errors = errorsOf(phones[2].page);
        await phones[2].page.goto(`/join/${code}`);
        await expect(phase(phones[2].page)).toHaveAttribute("data-phase", p0);

        // And the game goes on: the reloaded screens follow the next move.
        await move(host, phones);
        await expect(phase(host)).toHaveAttribute("data-phase", next, { timeout: 15_000 });
        await expect(phase(phones[0].page)).toHaveAttribute("data-phase", next, { timeout: 15_000 });
        await expect(phase(phones[2].page)).toHaveAttribute("data-phase", next, { timeout: 15_000 });
      });
    }
    expect(hostErrors).toEqual([]);
    for (const p of phones) expect(p.errors, p.name).toEqual([]);
  } finally {
    await approveDrafts(false);
    for (const p of phones) await p.ctx.close();
  }
});

test("a phone that loses its connection is shown as disconnected, then catches up on what it missed", async ({ browser, page: host }) => {
  test.setTimeout(180_000);
  const phones: Phone[] = [];
  try {
    for (const name of NAMES.slice(0, 3)) {
      const ctx = await browser.newContext(PHONE);
      phones.push({ ctx, page: await ctx.newPage(), name, errors: [] });
    }
    await host.goto("/play/group");
    await host.getByTestId("create-who_among_us").click();
    await host.waitForURL(/\/host\/\d{4}$/);
    const code = (await host.getByTestId("room-code").textContent())!.trim();
    for (const p of phones) {
      await p.page.goto(`/join/${code}`);
      await p.page.getByLabel("اسمك").fill(p.name);
      await p.page.getByTestId("consent").check();
      await p.page.getByRole("button", { name: "ادخل السهرة" }).click();
      await expect(p.page.getByTestId("player-lobby")).toBeVisible();
    }
    await host.getByTestId("host-start").click();
    await expect(phase(phones[2].page)).toHaveAttribute("data-phase", "prompts_collect");

    // Lina's Wi-Fi drops. Everyone is told.
    const lina = phones[2];
    await lina.ctx.setOffline(true);
    const t0 = Date.now();
    // Her own phone says so at once.
    await expect(lina.page.getByTestId("self-conn")).toBeVisible({ timeout: 3000 });
    await expect(phones[0].page.getByTestId("conn-toasts")).toContainText("Lina", { timeout: 90_000 });
    console.log(`drop seen after ${Date.now() - t0} ms`);
    await expect(host.getByTestId("seat-Lina").or(host.getByTestId("prompt-progress-Lina")).first()).toBeVisible();

    // The game moves on while she's away.
    await host.getByTestId("host-open-voting").click();
    await expect(phase(host)).toHaveAttribute("data-phase", "vote_open");

    // She comes back and catches up without reloading.
    await lina.ctx.setOffline(false);
    const t1 = Date.now();
    await expect(phase(lina.page)).toHaveAttribute("data-phase", "vote_open", { timeout: 60_000 });
    console.log(`caught up after ${Date.now() - t1} ms`);
    expect(Date.now() - t1).toBeLessThan(5000);
    await expect(lina.page.getByTestId("self-conn")).toHaveCount(0);
    await expect(phones[0].page.getByTestId("conn-toasts")).toContainText("Lina", { timeout: 30_000 });
  } finally {
    for (const p of phones) await p.ctx.close();
  }
});
