// tests/e2e/flagship-discovery-ux.spec.ts
// Playwright E2E suite for Prompt 15-E (instant dish search, filter pills, mobile filter sheet,
// Weekly Thali Preview) and Prompt 15-F (homepage quick-search, demo photo-first images).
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

test.describe("Prompt 15-F Homepage Quick Search & Demo Images", () => {
  test("Order Fresh Meals CTA stays above the fold and quick-search bar is visible on mobile", async ({
    page,
    viewport,
  }) => {
    await page.goto("/");
    await assertNoHorizontalOverflow(page);

    // Verify primary CTA is above the fold (y + height <= viewport height)
    const viewportHeight = viewport?.height ?? 844;
    const ctaLink = page.getByRole("link", { name: "Order Fresh Meals" });
    await expect(ctaLink).toBeVisible();
    const ctaBox = await ctaLink.boundingBox();
    expect((ctaBox?.y ?? 0) + (ctaBox?.height ?? 0)).toBeLessThanOrEqual(viewportHeight);

    // Quick-search form is present and labelled
    const searchForm = page.getByRole("search", { name: "Quick kitchen search" });
    await expect(searchForm).toBeVisible();
    const searchInput = page.getByLabel("Search dishes or kitchens");
    await expect(searchInput).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("homepage quick-search routes to /kitchens?q=... on submit", async ({ page }) => {
    await page.goto("/");
    const searchInput = page.getByLabel("Search dishes or kitchens");
    await expect(searchInput).toBeVisible();
    await searchInput.fill("dal");
    await searchInput.press("Enter");
    await expect(page).toHaveURL(/\/kitchens\?q=dal/, { timeout: 10_000 });
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("demo kitchen cards render photo-first images with naturalWidth > 0", async ({ page }) => {
    await page.goto("/kitchens");
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();

    const demoImgs = page.locator('img[src*="/images/demo/"]');
    const count = await demoImgs.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i += 1) {
      const naturalWidth = await demoImgs
        .nth(i)
        .evaluate((el) => (el as HTMLImageElement).naturalWidth);
      expect(naturalWidth).toBeGreaterThan(0);
    }
    await assertNoHorizontalOverflow(page);

    await page.goto("/kitchens/tiffin-ghar-demo");
    const dishImgs = page.locator('img[src*="/images/demo/"]');
    const dishImgCount = await dishImgs.count();
    expect(dishImgCount).toBeGreaterThan(0);
    const firstDishWidth = await dishImgs
      .first()
      .evaluate((el) => (el as HTMLImageElement).naturalWidth);
    expect(firstDishWidth).toBeGreaterThan(0);
    await assertNoHorizontalOverflow(page);
  });

  test("clear button appears and clears query on homepage search", async ({ page }) => {
    await page.goto("/");
    const searchInput = page.getByLabel("Search dishes or kitchens");
    await searchInput.fill("paneer");
    const clearBtn = page.getByRole("button", { name: "Clear search" });
    await expect(clearBtn).toBeVisible();
    await clearBtn.click();
    await expect(searchInput).toHaveValue("");
    await expect(clearBtn).not.toBeVisible();
  });
});
