// tests/e2e/marketplace-discovery.spec.ts
// Playwright E2E suite verifying landing copy, GlobalCartDrawer, mobile nav, auth UI, directory filters, and kitchen storefront.
import { expect, test } from "@playwright/test";

import { brandConfig } from "../../src/config/brand";

import { assertNoHorizontalOverflow } from "./helpers/e2e-ui";

test.describe("Marketplace public discovery, GlobalCartDrawer, mobile nav & auth UI", () => {
  test("renders crisp hero, empty GlobalCartDrawer, mobile bottom nav, directory filters, and populated GlobalCartDrawer", async ({
    context,
    page,
    viewport,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => { });
    const viewportWidth = viewport?.width ?? 1440;
    const isMobile = viewportWidth < 1024;

    await page.goto("/");

    await expect(page.getByRole("link", { name: brandConfig.name, exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: brandConfig.tagline })).toBeVisible();
    await expect(page.getByText(brandConfig.supportingMessage).first()).toBeVisible();
    await expect(page.getByText(brandConfig.description).first()).toBeVisible();
    await expect(page.getByRole("contentinfo")).toBeVisible();

    const orderCta = page.getByRole("link", { name: "Order Fresh Meals" });
    await expect(orderCta).toBeVisible();
    await expect(page.getByTestId("slot-countdown-badge").first()).toBeVisible();
    if (isMobile) {
      const box = await orderCta.boundingBox();
      expect(box).not.toBeNull();
      expect((box?.y ?? 999) + (box?.height ?? 0)).toBeLessThanOrEqual(844);
    }

    // Header Cart button opens GlobalCartDrawer empty state cleanly
    const cartBtn = page.getByTestId("header-cart-button");
    await expect(cartBtn).toBeVisible();
    await cartBtn.click();
    const emptyDrawer = page.getByTestId("global-cart-drawer");
    await expect(emptyDrawer).toBeVisible();
    await expect(
      emptyDrawer.getByText(
        "Your tiffin box is empty — pick fresh homestyle meals or a daily tiffin plan"
      )
    ).toBeVisible();
    await expect(emptyDrawer.getByRole("link", { name: "Browse Kitchens" })).toHaveAttribute(
      "href",
      "/kitchens"
    );
    await page.keyboard.press("Escape");
    await expect(emptyDrawer).toHaveCount(0);
    await assertNoHorizontalOverflow(page);

    // Trust pillars & interactive FAQ accordion
    await expect(page.getByRole("heading", { name: "FSSAI-Verified Home Kitchens" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Cooked Fresh After You Order" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Zero Surge Fees — Direct UPI" })).toBeVisible();

    const upiFaqTrigger = page.getByRole("button", { name: "How does UPI payment work?" });
    await upiFaqTrigger.click();
    await expect(upiFaqTrigger).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText(/submit the 12-digit UTR reference/i)).toBeVisible();

    // Check MobileBottomNav on mobile OR desktop Account nav
    if (isMobile) {
      const mobileNav = page.getByRole("navigation", { name: "Mobile navigation" });
      await expect(mobileNav).toBeVisible();
      await expect(mobileNav.getByRole("link", { name: "Home" })).toHaveAttribute(
        "aria-current",
        "page"
      );
      await mobileNav.getByRole("link", { name: "Account" }).click();
    } else {
      await page.getByRole("link", { name: "Sign in" }).click();
    }

    // Verify upgraded /auth/login card with Google OAuth CTA and Show/Hide password toggle
    await expect(page).toHaveURL(/\/auth\/login$/);
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    const passwordInput = page.getByLabel("Password", { exact: true });
    await expect(passwordInput).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(passwordInput).toHaveAttribute("type", "text");
    await assertNoHorizontalOverflow(page);

    await page.goto("/");

    // LocationPickerSheet is single source of truth for Active Areas
    const locationPill = page.getByTestId("header-location-pill");
    await expect(locationPill).toBeVisible();
    await locationPill.click();
    await page
      .getByRole("navigation", { name: "Browse active areas" })
      .getByRole("button", { name: "Central Sector Demo" })
      .click();

    await expect(page).toHaveURL(/\/kitchens\?locality=central-sector-demo/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Home kitchens directory" })
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // Clear locality via LocationPickerSheet -> All Localities
    await locationPill.click();
    await page
      .getByRole("navigation", { name: "Browse active areas" })
      .getByRole("button", { name: "All Localities" })
      .click();
    await expect(page).toHaveURL(/\/kitchens$/);

    const acceptingToggle = page.getByRole("button", { name: "Accepting Orders Now" });
    await acceptingToggle.click();
    await expect(page).toHaveURL(/accepting=1/);
    await expect(acceptingToggle).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("searchbox", { name: "Search dishes or kitchens" }).fill("Tiffin Ghar");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/q=Tiffin/);
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Spice Hearth Home Kitchen" })).toHaveCount(0);

    // Click into kitchen detail storefront, add a dish, and verify populated GlobalCartDrawer
    await page.getByRole("link", { name: "View Menu & Meal Slots" }).first().click();
    await expect(page).toHaveURL(/\/kitchens\/tiffin-ghar-demo$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Tiffin Ghar Kitchen" })
    ).toBeVisible();

    await page
      .getByRole("button", { name: "Increase quantity for Rajma Chawal Comfort Bowl" })
      .first()
      .click();
    await cartBtn.click();
    const populatedDrawer = page.getByTestId("global-cart-drawer");
    await expect(populatedDrawer).toBeVisible();
    await expect(populatedDrawer.getByText(/Tiffin Ghar Kitchen/)).toBeVisible();
    await expect(populatedDrawer.getByText("Rajma Chawal Comfort Bowl")).toBeVisible();
    await expect(
      populatedDrawer.getByRole("link", { name: "Proceed to Checkout" })
    ).toHaveAttribute("href", /\/checkout\?/);
    await assertNoHorizontalOverflow(page);

    await populatedDrawer.getByRole("button", { name: "Clear bag" }).click();
    await expect(
      populatedDrawer.getByText(
        "Your tiffin box is empty — pick fresh homestyle meals or a daily tiffin plan"
      )
    ).toBeVisible();
    await page.keyboard.press("Escape");

    const shareButton = page.getByRole("button", { name: "Share Tiffin Ghar Kitchen" });
    await expect(shareButton).toBeVisible();
    const shareBox = await shareButton.boundingBox();
    expect(shareBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await shareButton.click();

    const whatsappLink = page.getByRole("link", { name: "Share on WhatsApp" });
    await expect(whatsappLink).toBeVisible();
    await expect(whatsappLink).toHaveAttribute(
      "href",
      new RegExp(`^https://wa\\.me/\\?text=.*${encodeURIComponent(brandConfig.shortName)}`)
    );
    await page.getByRole("button", { name: "Copy Link" }).click();
    await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
    await page.keyboard.press("Escape");

    await assertNoHorizontalOverflow(page);
  });
});
