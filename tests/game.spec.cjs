const { expect, test } = require("@playwright/test");

async function clickCountry(page, code) {
  const { x, y } = await page.locator("#globe").evaluate((canvas, countryCode) => {
    const [x, y] = globe.projection(countryByCode.get(countryCode).point);
    const bounds = canvas.getBoundingClientRect();
    return { x: x + bounds.left, y: y + bounds.top };
  }, code);
  await page.mouse.click(x, y);
}

for (const [mode, expectedName, inputName, guess] of [
  ["Countries", "Algeria", "Country name", "Algeria"],
  ["Capitals", "Algiers", "Capital city name", "Algiers"],
]) {
  test(mode + " inspection is exclusive to Easy", async ({ page }) => {
    await page.addInitScript(() => { Math.random = () => 0; });
    await page.goto("/");
    await page.getByRole("button", { name: mode, exact: true }).click();
    const difficulty = page.getByLabel("Difficulty", { exact: true });
    const inspector = page.getByRole("complementary", { name: "Selected place" });

    await difficulty.selectOption("easy");
    await clickCountry(page, "DZ");
    await expect(inspector).toContainText(expectedName);

    for (const [level, tries] of [["medium", "10"], ["hard", "7"]]) {
      await difficulty.selectOption(level);
      await expect(inspector).toBeHidden();
      await clickCountry(page, "DZ");
      await expect(inspector).toBeHidden();
      await expect(page.locator("#guess-count")).toHaveText(tries);
      await expect(page.locator("#map-selection-title")).toBeEmpty();
      expect(await page.evaluate(() => Boolean(globe.inspected))).toBe(false);
    }

    await page.getByRole("button", { name: "Expand", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Expanded globe view" })).toBeVisible();
    await clickCountry(page, "DZ");
    await expect(inspector).toBeHidden();
    await page.keyboard.press("Escape");

    const input = page.getByRole("combobox", { name: inputName });
    await input.fill(guess);
    await input.press("Enter");
    await expect(page.locator(".history-entry")).toContainText(guess);
    await expect(page.locator(".history-entry")).toContainText("km");
    await expect(page.locator("#guess-count")).toHaveText("6");
  });
}

test("inspection checks the visible difficulty even before a change event", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Difficulty", { exact: true }).selectOption("easy");
  await clickCountry(page, "DZ");
  await expect(page.getByRole("complementary", { name: "Selected place" })).toBeVisible();
  await page.locator("#difficulty").evaluate((select) => { select.value = "hard"; });
  await clickCountry(page, "DZ");
  await expect(page.getByRole("complementary", { name: "Selected place" })).toBeHidden();
  await expect(page.locator("#map-selection-title")).toBeEmpty();
});

test("theme switches preserve an active round and survive reload", async ({ page }) => {
  await page.addInitScript(() => { Math.random = () => 0; });
  await page.goto("/");
  const theme = page.locator("html");
  await expect(theme).toHaveAttribute("data-theme", "light");
  const input = page.getByRole("combobox", { name: "Country name" });
  await input.fill("France");
  await input.press("Enter");
  await expect(page.locator("#guess-count")).toHaveText("9");

  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(theme).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("#guess-count")).toHaveText("9");
  await expect(page.locator(".history-entry")).toContainText("France");
  await page.reload();
  await expect(theme).toHaveAttribute("data-theme", "dark");

  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(theme).toHaveAttribute("data-theme", "light");
});
