// tests/e2e/flagship-discovery-ux.spec.ts
// Playwright E2E suite for Prompt 15-E: instant dish search, filter pills, mobile filter sheet,
// and Weekly Thali Preview sheet deep-linking into ?tab=plans at desktop and 390px mobile viewports.
import { expect, test } from "@playwright/test";

import { assertNoHorizontalOverflow } from "./helpers/e2e-ui";

test.describe("Prompt 15-E Flagship Discovery UI/UX", () => {
  test("instant dish search highlights matching dish badge, filters tiffins & slots, and previews Mon-Sat menu into ?tab=plans", async ({
    page,
    viewport,
  }) => {
    const isMobile = (viewport?.width ?? 1440) < 768;

    await page.goto("/kitchens");
    await expect(
      page.getByRole("heading", { level: 1, name: "Home kitchens directory" })
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Spice Hearth Home Kitchen" })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // 1. Instant dish search for "Rajma" matches Tiffin Ghar Kitchen dish and renders Serves pill
    await page.getByLabel("Search home kitchens").fill("Rajma");
    await expect(page).toHaveURL(/q=Rajma/, { timeout: 10_000 });
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();
    await expect(page.getByText("Serves: Rajma Chawal Comfort Bowl")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Spice Hearth Home Kitchen" })).toHaveCount(0);
    await assertNoHorizontalOverflow(page);

    // Clear search
    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(page).toHaveURL(/\/kitchens$/);
    await expect(page.getByRole("heading", { name: "Spice Hearth Home Kitchen" })).toBeVisible();

    // 2. Tiffin Plans filter narrows to kitchens offering recurring tiffin subscriptions
    if (isMobile) {
      const filtersTrigger = page.getByRole("button", { name: /^Filters/ });
      await expect(filtersTrigger).toBeVisible();
      const box = await filtersTrigger.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      await filtersTrigger.click();

      const sheet = page.getByTestId("mobile-filter-sheet");
      await expect(sheet).toBeVisible();
      await sheet.getByRole("button", { name: "Tiffin Plans" }).click();
      await sheet.getByRole("button", { name: "Show Kitchens" }).click();
    } else {
      const tiffinPill = page.getByRole("button", { name: "Tiffin Plans" });
      await expect(tiffinPill).toBeVisible();
      await tiffinPill.click();
    }

    await expect(page).toHaveURL(/tiffin=1/);
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Spice Hearth Home Kitchen" })).toHaveCount(0);
    await expect(page.getByTestId("kitchen-tiffin-pill").first()).toContainText("Tiffins from");
    await assertNoHorizontalOverflow(page);

    // 3. Weekly Menu preview modal displays Mon-Sat dishes and deep-links to ?tab=plans
    const weeklyMenuBtn = page.getByRole("button", { name: "Weekly Menu" }).first();
    await expect(weeklyMenuBtn).toBeVisible();
    const menuBtnBox = await weeklyMenuBtn.boundingBox();
    expect(menuBtnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await weeklyMenuBtn.click();

    await expect(page.getByLabel("Weekly tiffin menu")).toBeVisible();
    await expect(page.getByText(/Rajma Chawal, Jeera Aloo/)).toBeVisible();
    await expect(page.getByText(/Palak Paneer, Yellow Dal Tadka/)).toBeVisible();

    const plansCta = page.getByRole("link", { name: "View Plans & Subscribe" });
    await expect(plansCta).toHaveAttribute("href", "/kitchens/tiffin-ghar-demo?tab=plans");
    await plansCta.click();

    await expect(page).toHaveURL(/\/kitchens\/tiffin-ghar-demo\?tab=plans$/);
    const tiffinTab = page.getByRole("tab", { name: /Tiffin Plans/i });
    await expect(tiffinTab).toHaveAttribute("data-state", "active");
    await expect(page.getByRole("heading", { name: "3-Day Trial Lunch Tiffin" })).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("Pure Veg & Reset All Filters controls work smoothly with zero horizontal overflow", async ({
    page,
  }) => {
    await page.goto("/kitchens");
    await expect(page.getByRole("button", { name: "Accepting Orders Now" })).toBeVisible();

    await page.getByRole("button", { name: "Pure Veg" }).click();
    await expect(page).toHaveURL(/diet=pure_veg/);
    await expect(page.getByRole("button", { name: "Pure Veg" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    const resetBtn = page.getByRole("button", { name: /Reset All Filters/i }).first();
    await expect(resetBtn).toBeVisible();
    await resetBtn.click();

    await expect(page).toHaveURL(/\/kitchens$/);
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Spice Hearth Home Kitchen" })).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });
});
