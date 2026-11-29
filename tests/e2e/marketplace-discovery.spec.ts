// tests/e2e/marketplace-discovery.spec.ts
// Playwright E2E suite covering public landing discovery, locality switching, directory filtering, and menu navigation.
import { expect, test } from "@playwright/test";

import { brandConfig } from "../../src/config/brand";

import { assertNoHorizontalOverflow } from "./helpers/e2e-ui";

test.describe("Marketplace public discovery & directory filters", () => {
  test("renders editorial hero, locality switcher, trust strip, FAQ accordion, and filters kitchens", async ({
    page,
  }) => {
    await page.goto("/");

    const heroHeading = page.getByRole("heading", { level: 1, name: brandConfig.description });
    await expect(heroHeading).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // Trust pillars & interactive FAQ accordion
    await expect(page.getByRole("heading", { name: "FSSAI-Verified Home Kitchens" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Small-Batch Pre-Order Cut-Offs" })
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Direct & Transparent Pricing" })).toBeVisible();

    const upiFaqTrigger = page.getByRole("button", {
      name: "How does direct UPI payment and UTR verification work?",
    });
    await upiFaqTrigger.click();
    await expect(upiFaqTrigger).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText(/Submit the 12-digit UTR reference/i)).toBeVisible();

    // Header locality switcher navigates directly into filtered directory
    const localitySelect = page.getByRole("combobox", { name: "Select locality" });
    await expect(localitySelect).toBeVisible();
    await localitySelect.click();
    await page.getByRole("option", { name: "Central Sector Demo" }).click();

    await expect(page).toHaveURL(/\/kitchens\?locality=central-sector-demo/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Home kitchens directory" })
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();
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
    await assertNoHorizontalOverflow(page);
  });
});
