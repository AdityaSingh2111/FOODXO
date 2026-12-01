// tests/e2e/veg-mode-and-everyday.spec.ts
// Playwright E2E verifying global Pure Veg Mode filtering and 7-day Breakfast/Lunch tiffin plans across desktop & mobile.
import { expect, test } from "@playwright/test";

import { assertNoHorizontalOverflow } from "./helpers/e2e-ui";

test.describe("Global Pure Veg Mode & 7-Day Everyday Tiffins", () => {
  test("header Pure Veg Mode hides mixed kitchens on /kitchens, persists on reload, and restores via banner", async ({
    page,
  }) => {
    await page.goto("/kitchens");
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Spice Hearth Home Kitchen" })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const vegSwitch = page.getByRole("switch", { name: "Veg Mode" });
    await expect(vegSwitch).toBeVisible();
    await expect(vegSwitch).toContainText("VEG");
    await expect(vegSwitch).toHaveAttribute("aria-checked", "false");
    const switchBox = await vegSwitch.boundingBox();
    expect(switchBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    await vegSwitch.click();
    await expect(vegSwitch).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("veg-mode-banner")).toContainText(
      "Pure Veg Mode active — showing 100% vegetarian kitchens only"
    );
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Spice Hearth Home Kitchen" })).toHaveCount(0);
    await assertNoHorizontalOverflow(page);

    await page.reload();
    await expect(page.getByRole("switch", { name: "Veg Mode" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await expect(page.getByTestId("veg-mode-banner")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Spice Hearth Home Kitchen" })).toHaveCount(0);

    await page.getByRole("button", { name: "Turn off" }).click();
    await expect(page.getByRole("switch", { name: "Veg Mode" })).toHaveAttribute(
      "aria-checked",
      "false"
    );
    await expect(page.getByTestId("veg-mode-banner")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Spice Hearth Home Kitchen" })).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("storefront ?tab=plans renders Everyday (Mon-Sun) menu, Breakfast/Lunch slots, and rollover policy", async ({
    page,
  }) => {
    await page.goto("/kitchens/tiffin-ghar-demo?tab=plans");
    await expect(page.getByRole("tab", { name: /Daily Tiffins/i })).toHaveAttribute(
      "data-state",
      "active"
    );
    await expect(page.getByText("Everyday (Mon–Sun)").first()).toBeVisible();
    await expect(
      page.getByText(
        "Skip Breakfast by 8:00 PM prior day · Lunch by 9:00 AM · Dinner by 4:00 PM · Up to 2 skip rollovers"
      )
    ).toBeVisible();

    await expect(
      page.getByRole("heading", { name: "Weekly Everyday Breakfast Tiffin" })
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "3-Day Trial Lunch Tiffin" })).toBeVisible();
    await expect(page.getByText(/Sunday Special Paneer Butter Masala/).first()).toBeVisible();
    await expect(page.getByText(/Sunday Special Chole Bhature/).first()).toBeVisible();
    await expect(page.getByText(/Skip by 8:00 PM IST prior day/).first()).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.getByRole("button", { name: "Breakfast" }).click();
    await expect(
      page.getByRole("heading", { name: "Weekly Everyday Breakfast Tiffin" })
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "3-Day Trial Lunch Tiffin" })).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
  });
});
