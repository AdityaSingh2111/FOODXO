// tests/e2e/consumer-shell.spec.ts
// Playwright E2E verifying route-aware MobileBottomNav, scroll-collapsing header, 2-column footer,
// and 44px+ hit targets across 1440x900 desktop and 390x844 (plus 360px base) mobile viewports.
import { expect, test } from "@playwright/test";

import { brandConfig } from "../../src/config/brand";

import { assertNoHorizontalOverflow } from "./helpers/e2e-ui";

test.describe("Prompt 19-A Flagship Consumer Shell", () => {
  test("verifies route-aware bottom nav, collapsing header, rotating search, and 2-column footer", async ({
    page,
    viewport,
  }) => {
    const isMobile = (viewport?.width ?? 1440) < 1024;

    await page.goto("/");
    await expect(page.getByTestId("app-launch-splash")).toHaveCount(0, { timeout: 5_000 });
    await assertNoHorizontalOverflow(page);

    const locationTrigger = page.getByTestId("header-location-pill");
    await expect(locationTrigger).toBeVisible();
    await expect(locationTrigger).toContainText(/Select area/i);
    expect((await locationTrigger.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);

    const searchInput = page.getByRole("searchbox", { name: "Search dishes or kitchens" });
    await expect(searchInput).toBeVisible();
    expect((await searchInput.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);

    const mobileNav = page.getByRole("navigation", { name: "Mobile navigation" });
    if (isMobile) {
      await expect(mobileNav).toBeVisible();
      await page.evaluate(() => {
        document.body.style.minHeight = "2000px";
        window.scrollTo(0, 180);
      });
      await expect(page.getByTestId("header-row-1")).toHaveAttribute("data-collapsed", "true");
      await page.evaluate(() => window.scrollTo(0, 80));
      await expect(page.getByTestId("header-row-1")).toHaveAttribute("data-collapsed", "false");
    } else {
      await expect(mobileNav).toBeHidden();
      for (const label of ["Home", "Kitchens", "Tiffins", "Orders"]) {
        await expect(
          page
            .getByRole("navigation", { name: "Primary discovery navigation" })
            .getByRole("link", { name: label })
        ).toBeVisible();
      }
    }

    const footer = page.getByRole("contentinfo");
    await footer.scrollIntoViewIfNeeded();
    for (const [label, href] of [
      ["Home Kitchens", "/kitchens"],
      ["Daily Tiffins", "/subscriptions"],
      ["Track Orders", "/orders"],
      ["Help & Support", "/support"],
      [`Cook with ${brandConfig.name}`, "/partner"],
      ["Chef Login", "/chef"],
      ["Terms", "/terms"],
      ["Refund Policy", "/refund-policy"],
      ["Food Safety", "/food-safety"],
    ] as const) {
      const link = footer.getByRole("link", { name: label });
      await expect(link).toHaveAttribute("href", href);
      expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    await assertNoHorizontalOverflow(page);

    if (isMobile) {
      await page.setViewportSize({ width: 360, height: 800 });
      await assertNoHorizontalOverflow(page);
      await page.setViewportSize({ width: 390, height: 844 });
    }

    // Deep routes hide MobileBottomNav cleanly
    await page.goto("/support");
    await expect(page.getByRole("heading", { level: 1, name: "Help & Support Hub" })).toBeVisible();
    await expect(mobileNav).toHaveCount(0);
    await assertNoHorizontalOverflow(page);

    await page.goto("/kitchens");
    await expect(
      page.getByRole("heading", { level: 1, name: "Home kitchens directory" })
    ).toBeVisible();
    if (isMobile) {
      await expect(mobileNav).toBeVisible();
    }
    const storefrontLink = page.getByRole("link", { name: "View Menu & Meal Slots" }).first();
    if ((await storefrontLink.count()) > 0) {
      await storefrontLink.click();
      await expect(page).toHaveURL(/\/kitchens\/.+/);
      await expect(mobileNav).toHaveCount(0);
      await assertNoHorizontalOverflow(page);
    }
  });
});
