import { expect, test } from "@playwright/test";

/** The pilot hosts' guide: reachable from the group games menu, in both languages, and one printed sheet. */
test.skip(() => test.info().project.name !== "phone", "one run is enough");

for (const locale of ["ar", "en"] as const) {
  test(`the host guide opens from the group menu and prints on one page (${locale})`, async ({ page, browser }) => {
    const base = locale === "en" ? "/en" : "";
    await page.goto(`${base}/play/group`);
    await page.getByTestId("host-guide-link").click();
    await expect(page).toHaveURL(new RegExp(`${base}/host-guide$`));
    const guide = page.getByTestId("host-guide");
    await expect(guide.locator("ol > li")).toHaveCount(7);
    await expect(guide).toContainText(locale === "ar" ? "مافيا" : "Mafia");
    await expect(guide).toContainText(locale === "ar" ? "١٨+" : "18+");

    // Printed: navigation and buttons are hidden, and it fits one A4 sheet.
    const ctx = await browser.newContext();
    const print = await ctx.newPage();
    await print.goto(`${base}/host-guide`);
    await print.emulateMedia({ media: "print" });
    await expect(print.getByTestId("guide-print")).toBeHidden();
    await expect(print.getByRole("navigation")).toBeHidden();
    const pdf = (await print.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true })).toString("latin1");
    expect(pdf.match(/\/Type\s*\/Page[^s]/g)?.length).toBe(1);
    await ctx.close();
  });
}
