import { readFileSync } from "node:fs";
import path from "node:path";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type ConsoleMessage,
  type Page,
} from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";

/**
 * A sweep of every screen, in Arabic and English, on the phone and the TV:
 * no console errors, no sideways scrolling, every control has a name, and taps are at least 44 px.
 */

const PAGES = [
  "/",
  "/play",
  "/play/solo",
  "/play/group",
  "/play/trivia",
  "/play/daily",
  "/play/sudden",
  "/play/name-all",
  "/play/map",
  "/join",
  "/profile",
  "/titles",
  "/leagues",
  "/cup",
  "/groups",
  "/host-guide",
  "/groups/00000000-0000-0000-0000-000000000000/card",
  "/remote/0000",
  "/shop",
  "/login",
  "/privacy",
  "/terms",
  "/design",
  "/admin",
  "/no-such-page",
];

type Issue = string;

async function audit(page: Page): Promise<Issue[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth + 1)
      out.push(`scrolls sideways: ${doc.scrollWidth} > ${doc.clientWidth}`);
    const describe = (el: Element) => {
      const id = el.getAttribute("data-testid");
      const text = (el.textContent ?? "")
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 30);
      return `<${el.tagName.toLowerCase()}${id ? ` testid=${id}` : ""}> "${text}"`;
    };
    const nameOf = (el: Element): string => {
      const aria = el.getAttribute("aria-label");
      if (aria?.trim()) return aria;
      const by = el.getAttribute("aria-labelledby");
      if (by)
        return by
          .split(/\s+/)
          .map((i) => document.getElementById(i)?.textContent ?? "")
          .join(" ")
          .trim();
      if (
        el instanceof HTMLInputElement ||
        el instanceof HTMLSelectElement ||
        el instanceof HTMLTextAreaElement
      ) {
        const label = el.labels?.[0]?.textContent?.trim();
        if (label) return label;
        if (
          el instanceof HTMLInputElement &&
          (el.type === "submit" || el.type === "button")
        )
          return el.value;
        return el.getAttribute("placeholder") ?? "";
      }
      const alt = [...el.querySelectorAll("img[alt], svg[aria-label]")]
        .map((i) => i.getAttribute("alt") ?? i.getAttribute("aria-label"))
        .join(" ");
      return (
        ((el as HTMLElement).innerText ?? el.textContent ?? "").trim() ||
        alt.trim() ||
        el.getAttribute("title") ||
        ""
      );
    };
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return (
        r.width > 0 &&
        r.height > 0 &&
        s.visibility !== "hidden" &&
        s.display !== "none" &&
        !el.closest("[aria-hidden='true'], .sr-only")
      );
    };
    // Text cut short ("…") must still show something readable.
    for (const el of document.querySelectorAll(".truncate")) {
      if (
        visible(el) &&
        (el.textContent ?? "").trim() &&
        el.scrollWidth > el.clientWidth + 1 &&
        el.getBoundingClientRect().width < 40
      )
        out.push(
          `squeezed (${Math.round(el.getBoundingClientRect().width)}px): ${describe(el)}`,
        );
    }
    const controls = document.querySelectorAll(
      "a[href], button, [role='button'], input:not([type='hidden']), select, textarea, summary",
    );
    for (const el of controls) {
      if (!visible(el)) continue;
      if (!nameOf(el)) out.push(`no name: ${describe(el)}`);
      // Links inside running text and shapes on a map are exempt from the size rule.
      if (
        el.tagName === "A" &&
        el.closest("p, li") &&
        !el.className.includes("chunky")
      )
        continue;
      if (el.closest("svg")) continue;
      const r = el.getBoundingClientRect();
      if (
        el instanceof HTMLInputElement &&
        (el.type === "checkbox" || el.type === "radio")
      ) {
        const label = el.labels?.[0]?.getBoundingClientRect();
        if (label && label.height >= 44) continue;
      }
      if (Math.round(r.height) < 44 || Math.round(r.width) < 44)
        out.push(
          `small (${Math.round(r.width)}x${Math.round(r.height)}): ${describe(el)}`,
        );
    }
    return out;
  });
}

/** Collects console errors and page crashes until `stop()`. */
function watch(page: Page) {
  const errors: string[] = [];
  const onConsole = (m: ConsoleMessage) => {
    if (m.type() === "error" && !/404 \(Not Found\)/.test(m.text()))
      errors.push(m.text().slice(0, 160));
  };
  const onError = (e: Error) => errors.push(e.message.slice(0, 160));
  page.on("console", onConsole);
  page.on("pageerror", onError);
  return {
    errors,
    stop: () => (
      page.off("console", onConsole),
      page.off("pageerror", onError)
    ),
  };
}

for (const locale of ["ar", "en"] as const) {
  test(`every screen passes the sweep (${locale})`, async ({ page }) => {
    test.setTimeout(120_000);
    const report: string[] = [];
    for (const p of PAGES) {
      const url = locale === "en" ? `/en${p === "/" ? "" : p}` : p;
      const w = watch(page);
      await page.goto(url);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(300);
      await expect(page.locator("html")).toHaveAttribute(
        "dir",
        locale === "ar" ? "rtl" : "ltr",
      );
      for (const e of w.errors) report.push(`${url}: console: ${e}`);
      for (const i of await audit(page)) report.push(`${url}: ${i}`);
      w.stop();
    }
    console.log(
      `\n${test.info().project.name} ${locale}: ${report.length} issues\n${report.join("\n")}`,
    );
    expect(report).toEqual([]);
  });
}

// ------------------------------------------------------------------ room screens

const env = Object.fromEntries(
  readFileSync(path.join(__dirname, "../../.env.local"), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const db = () =>
  createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
const PHONE = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
};
const GAMES = [
  "trivia_team",
  "charades",
  "who_among_us",
  "mafia",
  "know_me",
  "bluff",
  "who_wrote",
] as const;
const NAMES = ["Rana", "Omar", "Lina", "Sami", "Dana"];

/** Drafts the room games need, approved for the sweep and put back afterwards. */
async function approveDrafts(on: boolean) {
  const status = on ? "approved" : "draft";
  await db().from("knowme_questions").update({ status }).eq("lang", "ar");
  await db()
    .from("bluff_facts")
    .update({ status, source_url: on ? "https://example.org/fact" : null })
    .eq("lang", "ar");
}

for (const locale of ["ar", "en"] as const) {
  test(`every room game's lobby and first screen pass the sweep (${locale})`, async ({
    browser,
    page: host,
  }) => {
    test.skip(
      test.info().project.name !== "host-720p",
      "the host side runs on the TV project",
    );
    test.setTimeout(300_000);
    const m = locale === "ar" ? ar : en;
    const pre = locale === "en" ? "/en" : "";
    const report: string[] = [];
    const check = async (who: string, page: Page, errors: string[]) => {
      await page.waitForTimeout(500);
      for (const e of errors.splice(0)) report.push(`${who}: console: ${e}`);
      for (const i of await audit(page)) report.push(`${who}: ${i}`);
    };
    await approveDrafts(true);
    const phones: {
      ctx: BrowserContext;
      page: Page;
      w: ReturnType<typeof watch>;
    }[] = [];
    try {
      for (let i = 0; i < NAMES.length; i++) {
        const ctx = await (browser as Browser).newContext(PHONE);
        const page = await ctx.newPage();
        phones.push({ ctx, page, w: watch(page) });
      }
      const hw = watch(host);
      for (const game of GAMES) {
        await host.goto(`${pre}/play/group`);
        await host.getByTestId(`create-${game}`).click();
        await host.waitForURL(/\/host\/\d{4}$/);
        const code = (await host
          .getByTestId("room-code")
          .textContent())!.trim();
        for (const [i, p] of phones.entries()) {
          console.log(`${game} ${code}: phone ${i + 1} joining`);
          await p.page.goto(`${pre}/join/${code}`);
          await p.page.getByLabel(m.join.nameLabel).fill(NAMES[i]);
          const consent = p.page.getByTestId("consent");
          // The first room asks for consent; later rooms remember it on this device.
          if (i < NAMES.length && game === GAMES[0])
            await consent.check({ timeout: 5000 });
          else await expect(consent).toHaveCount(0);
          await p.page
            .getByRole("button", { name: m.join.submit })
            .click({ timeout: 5000 });
          await expect(p.page.getByTestId("player-lobby")).toBeVisible();
        }
        await expect(host.getByTestId(`seat-${NAMES.at(-1)}`)).toBeVisible();
        await check(`${game} host lobby`, host, hw.errors);
        await check(`${game} phone lobby`, phones[0].page, phones[0].w.errors);
        await host.getByTestId("host-start").click();
        await host.waitForTimeout(1500);
        await check(`${game} host game`, host, hw.errors);
        for (const [i, p] of phones.entries())
          if (i < 2)
            await check(`${game} phone ${i + 1} game`, p.page, p.w.errors);
      }
    } finally {
      await approveDrafts(false);
      for (const p of phones) await p.ctx.close();
    }
    console.log(
      `\nrooms ${locale}: ${report.length} issues\n${report.join("\n")}`,
    );
    expect(report).toEqual([]);
  });
}
