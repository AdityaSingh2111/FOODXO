// tests/e2e/marketplace-discovery.spec.ts
// Playwright E2E suite verifying landing copy, mobile bottom nav, Google OAuth auth UI, directory filters, and kitchen storefront.
import { expect, test } from "@playwright/test";

import { brandConfig } from "../../src/config/brand";

import { assertNoHorizontalOverflow } from "./helpers/e2e-ui";

test.describe("Marketplace public discovery, mobile nav & auth UI", () => {
  test("renders crisp hero above fold, trust strip, mobile bottom nav, directory filters, and Google OAuth button", async ({
    context,
    page,
    viewport,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
    const viewportWidth = viewport?.width ?? 1440;
    const isMobile = viewportWidth < 1024;

    await page.goto("/");

    await expect(page.getByRole("link", { name: brandConfig.name, exact: true })).toBeVisible();
    const heroHeading = page.getByRole("heading", { level: 1, name: brandConfig.tagline });
    await expect(heroHeading).toBeVisible();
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

    // Header location picker navigates directly into filtered directory via Browse Active Areas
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
    if (isMobile) {
      const mobileNav = page.getByRole("navigation", { name: "Mobile navigation" });
      await expect(mobileNav.getByRole("link", { name: "Kitchens" })).toHaveAttribute(
        "aria-current",
        "page"
      );
    }
    await assertNoHorizontalOverflow(page);

    // Clear locality to view all kitchens, toggle Accepting Orders Now, and run search
    await page.getByRole("button", { name: "All Localities" }).click();
    await expect(page).toHaveURL(/\/kitchens$/);

    const acceptingToggle = page.getByRole("button", { name: "Accepting Orders Now" });
    await acceptingToggle.click();
    await expect(page).toHaveURL(/accepting=1/);
    await expect(acceptingToggle).toHaveAttribute("aria-pressed", "true");

    await page.getByLabel("Search home kitchens").fill("Tiffin Ghar");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/q=Tiffin/);
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Spice Hearth Home Kitchen" })).toHaveCount(0);

    // Click into kitchen detail storefront
    await page.getByRole("link", { name: "View Menu & Meal Slots" }).first().click();
    await expect(page).toHaveURL(/\/kitchens\/tiffin-ghar-demo$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Tiffin Ghar Kitchen" })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Rajma Chawal Comfort Bowl" }).first()
    ).toBeVisible();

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
