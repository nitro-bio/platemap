import { expect, type Page, test } from "@playwright/test";

const wellCenter = async (page: Page, label: string) => {
  const box = await page
    .getByRole("gridcell", { name: label, exact: false })
    .first()
    .boundingBox();
  if (!box) throw new Error(`No box for ${label}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

const selection = (page: Page) => page.locator("#selection");

for (const major of [18, 19]) {
  test.describe(`React ${major}`, () => {
    test.beforeEach(async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      await page.goto(`/react${major}/`);
      await expect(page.locator("#react-version")).toHaveText(
        new RegExp(`^${major}\\.`),
      );
      expect(errors).toEqual([]);
    });

    test("renders an accessible 96-well grid", async ({ page }) => {
      const grid = page.getByRole("grid", { name: "96-well plate" });
      await expect(grid.getByRole("gridcell")).toHaveCount(96);
      await expect(grid.locator('[tabindex="0"]')).toHaveCount(1);
    });

    test("drag selects a rectangle", async ({ page }) => {
      const from = await wellCenter(page, "B2");
      const to = await wellCenter(page, "C4");
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 8 });
      await page.mouse.up();
      // B2:C4 on a 12-column plate.
      await expect(selection(page)).toHaveText("13,14,15,25,26,27");
    });

    test("shift+click adds a well exactly once", async ({ page }) => {
      await page.getByRole("gridcell", { name: "A2" }).click();
      await page
        .getByRole("gridcell", { name: "A3" })
        .click({ modifiers: ["Shift"] });
      await expect(selection(page)).toHaveText("1,2");
      await page
        .getByRole("gridcell", { name: "A3" })
        .click({ modifiers: ["Shift"] });
      await expect(selection(page)).toHaveText("1");
    });

    test("keyboard selection and undo", async ({ page }) => {
      await page.getByRole("gridcell", { name: "A1, Control" }).click();
      await page.keyboard.press("Shift+ArrowRight");
      await page.keyboard.press("Shift+ArrowDown");
      await expect(selection(page)).toHaveText("0,1,12,13");
      await page.keyboard.press("Escape");
      await expect(selection(page)).toHaveText("");
      await page.locator("#exclude").click();
      await expect(
        page.getByRole("gridcell", { name: "H12, excluded" }),
      ).toBeVisible();
      await page.locator("#undo").click();
      await expect(
        page.getByRole("gridcell", { name: "H12", exact: true }),
      ).toBeVisible();
    });

    test("styles stay inside the component", async ({ page }) => {
      const hostButton = page.locator("#host-button");
      await expect(hostButton).toHaveCSS("padding", "3px");
      await expect(page.locator("body")).toHaveCSS("margin", "12px");
      const heading = page.locator("#host-heading");
      const headingSize = await heading.evaluate(
        (element) => getComputedStyle(element).fontSize,
      );
      // The default h2 size; the library must not reset headings globally.
      expect(Number.parseFloat(headingSize)).toBeGreaterThan(20);
    });

    test("tokens can be overridden on an ancestor", async ({ page }) => {
      await page.evaluate(() =>
        document.body.style.setProperty(
          "--platemap-well-background",
          "rgb(1, 2, 3)",
        ),
      );
      await expect(page.locator('[data-well="1"] .platemap-well')).toHaveCSS(
        "background-color",
        "rgb(1, 2, 3)",
      );
    });

    test("dark mode keeps selected wells readable", async ({ page }) => {
      await page.getByRole("gridcell", { name: "A2" }).click();
      await page.locator("#theme").click();
      const well = page.locator('[data-well="1"] .platemap-well');
      const background = await well.evaluate(
        (element) => getComputedStyle(element).backgroundColor,
      );
      const color = await well.evaluate(
        (element) => getComputedStyle(element).color,
      );
      expect(background).toBe("rgb(39, 39, 42)");
      expect(color).toBe("rgb(212, 212, 216)");
    });
  });
}
