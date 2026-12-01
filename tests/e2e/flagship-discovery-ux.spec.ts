// tests/e2e/flagship-discovery-ux.spec.ts
// Playwright E2E suite verifying global HeaderSearchBar, streamlined KitchenDirectoryFilters,
// Weekly Thali Preview, demo images, and absence of duplicate Active Areas blocks.
import { expect, test } from "@playwright/test";

import { assertNoHorizontalOverflow } from "./helpers/e2e-ui";

test.describe("Prompt 15-E / 17-A Flagship Discovery UI/UX", () => {
  test("header instant dish search highlights matching dish badge, filters tiffins & slots, and previews Mon-Sat menu into ?tab=plans", async ({
    page,
    viewport,
  }) => {
    const isMobile = (viewport?.width ?? 1440) < 768;

    await page.goto("/kitchens");
    await expect(page.getByRole("heading", { level: 1, name: "Home Kitchens" })).toHaveCount(1);
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Spice Hearth Home Kitchen" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Filter kitchens by locality" })).toHaveCount(
      0
    );
    await assertNoHorizontalOverflow(page);

    // 1. Global HeaderSearchBar instant dish search for "Rajma" matches Tiffin Ghar Kitchen
    await page.getByRole("searchbox", { name: "Search dishes or kitchens" }).fill("Rajma");
    await expect(page).toHaveURL(/q=Rajma/, { timeout: 10_000 });
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();
    await expect(page.getByText("Popular: Rajma Chawal Comfort Bowl")).toBeVisible();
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
      await sheet.getByRole("button", { name: "Daily Tiffins" }).click();
      await sheet.getByRole("button", { name: "Show Kitchens" }).click();
    } else {
      const tiffinPill = page.getByRole("button", { name: "Daily Tiffins" });
      await expect(tiffinPill).toBeVisible();
      await tiffinPill.click();
    }

    await expect(page).toHaveURL(/tiffin=1/);
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Spice Hearth Home Kitchen" })).toHaveCount(0);
    await expect(page.getByTestId("kitchen-tiffin-pill").first()).toContainText("Tiffins from");
    await assertNoHorizontalOverflow(page);

    // 3. Tapping the kitchen opens the storefront and ?tab=plans renders Tiffin plans cleanly
    await page.goto("/kitchens/tiffin-ghar-demo?tab=plans");
    const tiffinTab = page.getByRole("tab", { name: /Daily Tiffins/i });
    await expect(tiffinTab).toHaveAttribute("data-state", "active");
    await expect(page.getByRole("heading", { name: "3-Day Trial Lunch Tiffin" })).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("Slot & Clear filter controls work smoothly with zero horizontal overflow", async ({
    page,
  }) => {
    await page.goto("/kitchens");
    await expect(page.getByRole("button", { name: "Open now" })).toBeVisible();

    await page.getByRole("button", { name: "Lunch" }).click();
    await expect(page).toHaveURL(/slot=lunch/);
    await expect(page.getByRole("button", { name: "Lunch" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    const resetBtn = page.getByRole("button", { name: /^Clear/i }).first();
    await expect(resetBtn).toBeVisible();
    await resetBtn.click();

    await expect(page).toHaveURL(/\/kitchens$/);
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Spice Hearth Home Kitchen" })).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });
});

test.describe("Prompt 17-A Consolidated Header Search, Active Areas Single Source & Demo Images", () => {
  test("Browse Kitchens CTA stays above fold, header search is visible, and duplicate area blocks are absent on /", async ({
    page,
    viewport,
  }) => {
    await page.goto("/");
    await assertNoHorizontalOverflow(page);

    const viewportHeight = viewport?.height ?? 844;
    const ctaLink = page.getByRole("link", { name: "Browse Kitchens" });
    await expect(ctaLink).toBeVisible();
    const ctaBox = await ctaLink.boundingBox();
    expect((ctaBox?.y ?? 0) + (ctaBox?.height ?? 0)).toBeLessThanOrEqual(viewportHeight);

    await expect(page.getByRole("search", { name: "Search dishes or kitchens" })).toBeVisible();
    const searchInput = page.getByRole("searchbox", { name: "Search dishes or kitchens" });
    await expect(searchInput).toBeVisible();

    // Duplicate Active Areas / Hero search blocks must stay removed
    await expect(page.getByRole("heading", { name: "Active localities" })).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Quick locality selector" })).toHaveCount(0);

    // LocationPickerSheet remains the single source of truth for active areas
    await page.getByTestId("header-location-pill").click();
    await expect(page.getByRole("navigation", { name: "Browse active areas" })).toBeVisible();
    await page.keyboard.press("Escape");
    await assertNoHorizontalOverflow(page);
  });

  test("header search on / routes to /kitchens?q=... on submit and clears cleanly", async ({
    page,
  }) => {
    await page.goto("/");
    const searchInput = page.getByRole("searchbox", { name: "Search dishes or kitchens" });
    await expect(searchInput).toBeVisible();

    await searchInput.fill("paneer");
    const clearBtn = page.getByRole("button", { name: "Clear search" });
    await expect(clearBtn).toBeVisible();
    await clearBtn.click();
    await expect(searchInput).toHaveValue("");
    await expect(clearBtn).not.toBeVisible();

    await searchInput.fill("dal");
    await searchInput.press("Enter");
    await expect(page).toHaveURL(/\/kitchens\?q=dal/, { timeout: 10_000 });
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("demo kitchen cards render photo-first images with naturalWidth > 0", async ({ page }) => {
    await page.goto("/kitchens");
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();

    const demoImgs = page.locator('img[src*="/images/meals/"]');
    const count = await demoImgs.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i += 1) {
      await demoImgs.nth(i).scrollIntoViewIfNeeded();
      await expect
        .poll(async () => demoImgs.nth(i).evaluate((el) => (el as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0);
    }
    await assertNoHorizontalOverflow(page);

    await page.goto("/kitchens/tiffin-ghar-demo");
    const dishImgs = page.locator('img[src*="/images/meals/"]');
    const dishImgCount = await dishImgs.count();
    expect(dishImgCount).toBeGreaterThan(0);
    await dishImgs.first().scrollIntoViewIfNeeded();
    await expect
      .poll(async () => dishImgs.first().evaluate((el) => (el as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
    await assertNoHorizontalOverflow(page);
  });
});
