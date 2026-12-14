const { expect, test } = require("@playwright/test");

async function clickCountry(page, code) {
  await expect.poll(() => page.locator("#globe").evaluate((canvas) => {
    const { width, height } = canvas.getBoundingClientRect();
    return width === globe.width && height === globe.height;
  })).toBe(true);
  const { x, y } = await page.locator("#globe").evaluate((canvas, countryCode) => {
    const [x, y] = globe.projection(countryByCode.get(countryCode).point);
    const bounds = canvas.getBoundingClientRect();
    return { x: x + bounds.left, y: y + bounds.top };
  }, code);
  await page.mouse.click(x, y);
}

async function globeAnchor(page, offsetX, offsetY) {
  return page.evaluate(([dx, dy]) => {
    const rect = globe.canvas.getBoundingClientRect();
    const x = Math.round(rect.left + rect.width / 2 + dx);
    const y = Math.round(rect.top + rect.height / 2 + dy);
    const local = [x - rect.left, y - rect.top];
    return { x, y, local, point: globe.pointAt(local) };
  }, [offsetX, offsetY]);
}

async function anchorError(page, { point, local }) {
  return page.evaluate(({ point, local }) => {
    const [x, y] = globe.projection(point);
    return Math.hypot(x - local[0], y - local[1]);
  }, { point, local });
}

test("wheel and double-click zoom keep the cursor on the map location, including at close range", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#map-scale span")).not.toBeEmpty();
  const cursor = await globeAnchor(page, 100, -65);
  await page.mouse.dblclick(cursor.x, cursor.y);
  await expect.poll(() => page.evaluate(() => globe.zoom)).toBe(2);
  expect(await anchorError(page, cursor)).toBeLessThan(1);

  await page.mouse.move(cursor.x, cursor.y);
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -500);
  await expect.poll(() => page.evaluate(() => globe.zoom)).toBe(160);
  expect(await anchorError(page, cursor)).toBeLessThan(1);
  await expect(page.locator("#map-scale span")).toHaveText(/^(5|10) km$/);

  await page.mouse.down();
  await page.mouse.move(cursor.x + 42, cursor.y + 28, { steps: 5 });
  await page.mouse.up();
  const dragged = { ...cursor, local: [cursor.local[0] + 42, cursor.local[1] + 28] };
  expect(await anchorError(page, dragged)).toBeLessThan(1);

  await page.keyboard.down("Shift");
  await page.mouse.dblclick(cursor.x + 42, cursor.y + 28);
  await page.keyboard.up("Shift");
  await expect.poll(() => page.evaluate(() => globe.zoom)).toBe(80);
  expect(await anchorError(page, dragged)).toBeLessThan(1);
  await page.getByRole("button", { name: "Zoom out", exact: true }).click();
  await expect.poll(() => page.evaluate(() => globe.zoom)).toBeCloseTo(80 / Math.SQRT2);
  const center = await globeAnchor(page, 0, 0);
  await page.mouse.move(center.x, center.y);
  for (let i = 0; i < 7; i++) await page.mouse.wheel(0, 500);
  await expect.poll(() => page.evaluate(() => globe.zoom)).toBe(.5);
  await page.getByRole("button", { name: "Reset globe view" }).click();
  expect(await page.evaluate(() => ({ zoom: globe.zoom, view: globe.view }))).toEqual({ zoom: 1, view: [-13, 23] });
});

test("a two-finger pinch zooms and pans together without placing a pin", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce",
  });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.locator("#map-scale span")).not.toBeEmpty();
    const spotMode = page.getByRole("button", { name: "Spot the Country", exact: true });
    await spotMode.tap();
    await expect(spotMode).toHaveAttribute("aria-pressed", "true");
    const pin = page.getByRole("button", { name: "Lock in pin" });
    const anchor = await globeAnchor(page, 20, -15);
    const session = await context.newCDPSession(page);
    const fingers = (x, y, spread) => [{ id: 0, x: x - spread, y }, { id: 1, x: x + spread, y }];
    const touch = (type, touchPoints) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
    await touch("touchStart", fingers(anchor.x, anchor.y, 22));
    await touch("touchMove", fingers(anchor.x + 18, anchor.y + 24, 54));
    await touch("touchEnd", []);

    await expect.poll(() => page.evaluate(() => globe.zoom)).toBeCloseTo(54 / 22);
    const pinched = { ...anchor, local: [anchor.local[0] + 18, anchor.local[1] + 24] };
    expect(await anchorError(page, pinched)).toBeLessThan(2);
    await expect(pin).toBeDisabled();
  } finally {
    await context.close();
  }
});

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

test("Explore labels the globe and locates every country through the atlas", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Difficulty", { exact: true }).selectOption("hard");
  await page.getByRole("button", { name: "Explore", exact: true }).click();
  const atlas = page.getByRole("region", { name: "Country atlas" });
  const inspector = page.getByRole("complementary", { name: "Selected place" });
  await expect(atlas.getByRole("button")).toHaveCount(197);
  await expect(page.locator("#guess-form")).toBeHidden();
  await expect.poll(() => page.evaluate(() => globe.labelTargets.length)).toBeGreaterThan(10);
  await clickCountry(page, "DZ");
  await expect(inspector).toContainText("Algeria");
  await expect(inspector).toContainText("Algiers");
  await expect(inspector.getByRole("button", { name: "Use as guess" })).toBeHidden();

  await page.getByRole("searchbox", { name: "Search the country atlas" }).fill("japan");
  await atlas.getByRole("button", { name: "Japan" }).click();
  await expect(inspector).toContainText("Tokyo");
  await expect.poll(() => page.evaluate(() => globe.view)).toEqual(await page.evaluate(() => countryByCode.get("JP").point));

  await page.getByRole("searchbox", { name: "Search the country atlas" }).fill("vatican");
  await atlas.getByRole("button", { name: "Vatican City" }).click();
  await expect.poll(() => page.evaluate(() => globe.labelTargets[0]?.place.code)).toBe("VA");

  await page.getByRole("button", { name: "Countries", exact: true }).click();
  await expect(page.getByLabel("Difficulty", { exact: true })).toHaveValue("hard");
  await clickCountry(page, "DZ");
  await expect(inspector).toBeHidden();
  expect(await page.evaluate(() => globe.showCountryLabels)).toBe(false);
});

test("Spot the Country scores the country under a confirmed pin", async ({ page }) => {
  await page.addInitScript(() => { Math.random = () => 0; });
  await page.goto("/");
  await page.getByRole("button", { name: "Spot the Country", exact: true }).click();
  const target = await page.evaluate(() => answer.code);
  const pin = page.getByRole("button", { name: "Lock in pin" });
  const count = page.locator("#guess-count");
  await expect(page.locator("#globe-heading")).toHaveText("Find Albania");
  await expect(pin).toBeDisabled();

  // The center of the starting view sits near land, so aim into the Atlantic.
  await page.evaluate(() => globe.flyTo([-35, 17]));
  await expect.poll(() => page.evaluate(() => globe.view.map(Math.round))).toEqual([-35, 17]);
  await page.locator("#globe").press("Enter");
  await expect(pin).toBeDisabled();
  await expect(count).toHaveText("3");

  await clickCountry(page, "FR");
  await expect(pin).toBeEnabled();
  await expect(count).toHaveText("3");
  await expect(page.locator("#pin-status")).not.toContainText("France");
  await clickCountry(page, "ES");
  await pin.click();
  await expect(count).toHaveText("2");
  await expect(page.locator(".history-entry")).toContainText("Spain");
  await expect.poll(() => page.evaluate(() => d3.geoDistance(globe.view, guesses[0].point))).toBeLessThan(1e-6);

  await clickCountry(page, target);
  await pin.click();
  await expect(page.getByRole("heading", { name: "You found it!" })).toBeVisible();
  await expect(page.locator(".history-entry").first()).toContainText("0 km");
  await expect(page.getByRole("link", { name: "Country on Wikipedia" })).toHaveAttribute("href", /Albania$/);
  await page.getByRole("button", { name: "Next country" }).click();
  await expect(count).toHaveText("3");
  await expect(page.locator("#globe-heading")).toHaveText("Find Afghanistan");
});

test("Spot the Country supports tiny countries and reports results in the expanded globe", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Spot the Country", exact: true }).click();
  await page.getByRole("button", { name: "Expand", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Expanded globe view" });
  await expect(dialog).toBeVisible();
  const point = await page.evaluate(() => {
    answer = countryByCode.get("VA");
    globe.flyTo(answer.point);
    return answer.point;
  });
  await expect.poll(() => page.evaluate((target) => d3.geoDistance(globe.view, target), point)).toBeLessThan(1e-6);
  await expect.poll(() => page.evaluate(() => globe.smallTargets.some(({ place }) => place.code === "VA"))).toBe(true);
  await clickCountry(page, "VA");
  await dialog.getByRole("button", { name: "Lock in pin" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Correct! You pinned Vatican City.");
  expect(await page.evaluate(() => globe.pins.get(answer).point)).toEqual(point);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "You found it!" })).toBeVisible();
});
