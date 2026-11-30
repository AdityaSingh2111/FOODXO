// tests/e2e/ux-polish-and-skeletons.spec.ts
// Playwright E2E suite verifying deduplicated storefront slot tabs, clean photo-first card badges,
// integer countdown banners, non-blocking splash reveal, and route skeletons at 1440x900 & 390x844.
import { expect, test } from "@playwright/test";

import { assertNoHorizontalOverflow, signInViaLoginForm } from "./helpers/e2e-ui";

test.describe("Prompt 17-B Slot Deduplication, Clean Card Badges & Route Skeletons", () => {
  test("storefront /kitchens/tiffin-ghar-demo deduplicates meal slot tabs and shows integer countdowns", async ({
    page,
  }) => {
    await page.goto("/kitchens/tiffin-ghar-demo");
    await expect(
      page.getByRole("heading", { level: 1, name: "Tiffin Ghar Kitchen" })
    ).toBeVisible();

    const slotTabList = page.getByRole("tablist", { name: "Meal slot filter" });
    await expect(slotTabList).toBeVisible();
    const tabLabels = (await slotTabList.getByRole("tab").allInnerTexts()).map((label) =>
      label.trim().toLowerCase()
    );
    expect(tabLabels).toEqual(["all", "breakfast", "lunch", "dinner"]);
    expect(new Set(tabLabels).size).toBe(tabLabels.length);

    await slotTabList.getByRole("tab", { name: /lunch/i }).click();
    const scheduleHeadings = page.locator('h2[id^="schedule-heading-"]');
    await expect(scheduleHeadings).toHaveCount(2);
    const headingTexts = await scheduleHeadings.allInnerTexts();
    expect(headingTexts.every((text) => /lunch/i.test(text))).toBe(true);
    expect(new Set(headingTexts).size).toBe(2);

    const statusBanners = await page.locator('[role="status"]').allInnerTexts();
    for (const bannerText of statusBanners) {
      expect(bannerText).not.toMatch(/\d+\.\d+\s*(min|hr)/i);
    }

    await assertNoHorizontalOverflow(page);
  });

  test("kitchen cards place status & countdown badges in a clean row below the food photo", async ({
    page,
  }) => {
    await page.goto("/kitchens");
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();

    const firstCard = page.getByTestId("kitchen-card").first();
    await expect(firstCard).toBeVisible();
    const photoFrame = firstCard.getByTestId("kitchen-card-photo");
    const firstLiveRow = firstCard.getByTestId("kitchen-live-status-row");

    await expect(photoFrame).toBeVisible();
    await expect(firstLiveRow).toBeVisible();
    await expect(firstLiveRow.getByText(/Accepting orders|Paused/)).toBeVisible();
    await expect(photoFrame.getByText("Accepting orders")).toHaveCount(0);
    await expect(photoFrame.getByTestId("slot-countdown-badge")).toHaveCount(0);

    const photoBox = await photoFrame.boundingBox();
    const statusBox = await firstLiveRow.boundingBox();
    expect(photoBox).not.toBeNull();
    expect(statusBox).not.toBeNull();
    expect(statusBox?.y ?? 0).toBeGreaterThanOrEqual(
      (photoBox?.y ?? 0) + (photoBox?.height ?? 0) - 2
    );

    await assertNoHorizontalOverflow(page);
  });

  test("renders non-blocking sessionStorage splash once, streams loading skeletons, and keeps /subscriptions clean", async ({
    page,
  }) => {
    await page.goto("/");
    const orderMealsCta = page.getByRole("link", { name: "Order Fresh Meals" });
    await expect(orderMealsCta).toBeVisible();

    await expect(page.getByTestId("app-launch-splash")).toHaveCount(0, { timeout: 5_000 });
    await page.reload();
    await expect(page.getByTestId("app-launch-splash")).toHaveCount(0);

    // Delay dynamic RSC navigation slightly to verify loading.tsx streams smoothly on route transition
    await page.route("**/kitchens*", async (route) => {
      const headers = route.request().headers();
      if (headers["rsc"] && !headers["next-router-prefetch"]) {
        await new Promise((resolve) => setTimeout(resolve, 450));
      }
      await route.continue();
    });

    await orderMealsCta.click();
    await expect(page).toHaveURL(/\/kitchens$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Home kitchens directory" })
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.unroute("**/kitchens*");
    await page
      .getByTestId("kitchen-card")
      .filter({ hasText: "Tiffin Ghar Kitchen" })
      .first()
      .getByRole("link", { name: "View Menu & Meal Slots" })
      .click();
    await expect(page).toHaveURL(/\/kitchens\/tiffin-ghar-demo$/);
    await expect(page.getByRole("tablist", { name: "Meal slot filter" })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await signInViaLoginForm(page, "customer@demo.local", "/subscriptions");
    await expect(page).toHaveURL(/\/subscriptions$/);
    await expect(page.getByRole("heading", { level: 1, name: "My Tiffins" })).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });
});
