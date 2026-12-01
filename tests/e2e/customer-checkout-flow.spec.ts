// tests/e2e/customer-checkout-flow.spec.ts
// Playwright E2E suite verifying authenticated customer cart building, checkout, UPI QR card, and UTR submission.
import { expect, test } from "@playwright/test";

import { cancelE2ECheckoutOrder } from "./helpers/e2e-supabase";
import {
  assertNoHorizontalOverflow,
  generateUnique12DigitUtr,
  signInViaLoginForm,
} from "./helpers/e2e-ui";

test.describe("Customer cart, checkout & manual UPI UTR flow", () => {
  test("adds dishes on storefront, places order at checkout, copies UPI ID, and submits 12-digit UTR", async ({
    browser,
    viewport,
  }) => {
    const context = await browser.newContext({ viewport });
    try {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    } catch {
      // Headless variants without clipboard prompt permissions still validate UI interactions.
    }

    const page = await context.newPage();
    let createdOrderId: string | null = null;
    try {
      await signInViaLoginForm(page, "customer@demo.local", "/kitchens/tiffin-ghar-demo");

      await expect(page).toHaveURL(/\/kitchens\/tiffin-ghar-demo$/);
      await expect(
        page.getByRole("heading", { level: 1, name: "Tiffin Ghar Kitchen" })
      ).toBeVisible();

      // Add 2 portions to exceed minimum order value reliably on first open schedule
      await page.getByRole("button", { name: "Add Rajma Chawal Comfort Bowl" }).first().click();
      await page
        .getByRole("button", { name: "Increase quantity for Rajma Chawal Comfort Bowl" })
        .first()
        .click();

      const viewportWidth = viewport?.width ?? 1440;
      if (viewportWidth < 1024) {
        const mobileBar = page.getByRole("region", { name: "Mobile order bag bar" });
        await expect(mobileBar).toBeVisible();
        await mobileBar.getByRole("button", { name: "View Bag" }).click();
        const bagDialog = page.getByRole("dialog");
        await expect(bagDialog).toBeVisible();
        await bagDialog.getByRole("link", { name: "Proceed to checkout" }).click();
      } else {
        await page.getByRole("link", { name: "Proceed to checkout" }).click();
      }

      await expect(page).toHaveURL(/\/checkout\?/);
      await expect(
        page.getByRole("heading", { level: 1, name: /Checkout — Tiffin Ghar Kitchen/ })
      ).toBeVisible();
      await expect(page.getByText("Price breakdown")).toBeVisible();
      await assertNoHorizontalOverflow(page);

      if (viewportWidth < 1024) {
        await page.getByRole("button", { name: "Place Order & Pay" }).click();
      } else {
        await page.getByRole("button", { name: "Proceed to UPI payment" }).click();
      }
      await expect(page).toHaveURL(/\/orders\/[0-9a-f-]+$/);
      createdOrderId = page.url().split("/").pop() ?? null;
      await assertNoHorizontalOverflow(page);

      // Verify local SVG UPI QR card and interactive copy button
      await expect(
        page.getByRole("heading", { name: "Complete Manual UPI Payment" })
      ).toBeVisible();
      if (viewportWidth < 640) {
        await expect(page.getByRole("link", { name: /Pay .* via UPI App/ })).toBeVisible();
        await page.getByRole("button", { name: /Show QR code/ }).click();
      } else {
        await expect(page.getByRole("link", { name: "Pay via UPI App" })).toBeVisible();
      }
      await expect(page.getByRole("img", { name: "UPI Payment QR Code" })).toBeVisible();

      const copyButton = page.getByRole("button", { name: "Copy UPI ID" });
      await copyButton.click();
      await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();

      // Submit valid unique 12-digit UTR
      const utr = generateUnique12DigitUtr();
      await page.getByLabel("12-digit UPI UTR reference").fill(utr);
      await page.getByRole("button", { name: "Submit 12-digit UTR" }).click();

      await expect(
        page.getByRole("heading", { name: "UTR Submitted — Pending Admin Verification" })
      ).toBeVisible();
      await expect(page.getByText(utr)).toBeVisible();
    } finally {
      if (createdOrderId) {
        await cancelE2ECheckoutOrder(createdOrderId);
      }
      await context.close();
    }
  });

  test("shows floating ActiveOrderPill across routes and restores cart via 1-tap Order Again", async ({
    page,
    viewport,
  }) => {
    const isMobile = (viewport?.width ?? 1440) < 1024;
    await signInViaLoginForm(page, "customer@demo.local", "/");

    const pill = page.getByRole("complementary", { name: "Active order tracker" });
    await expect(pill).toBeVisible();
    await expect(pill.getByRole("link", { name: "Track" })).toHaveAttribute(
      "href",
      /\/orders\/[0-9a-f-]+$/
    );

    if (isMobile) {
      const mobileNav = page.getByRole("navigation", { name: "Mobile navigation" });
      const pillBox = await pill.boundingBox();
      const navBox = await mobileNav.boundingBox();
      expect(pillBox).not.toBeNull();
      expect(navBox).not.toBeNull();
      expect((pillBox?.y ?? 999) + (pillBox?.height ?? 0)).toBeLessThanOrEqual(
        (navBox?.y ?? 0) + 1
      );
    }
    await assertNoHorizontalOverflow(page);

    await page.goto("/orders");
    await expect(pill).toBeVisible();

    await pill.getByRole("button", { name: "Dismiss active order tracker" }).click();
    await expect(pill).toHaveCount(0);

    await page.getByRole("button", { name: "Order Again" }).first().click();
    await expect(page).toHaveURL(/\/kitchens\/tiffin-ghar-demo\?reorder=1$/);
    await expect(pill).toHaveCount(0);

    if (isMobile) {
      const mobileBar = page.getByRole("region", { name: "Mobile order bag bar" });
      await expect(mobileBar).toBeVisible();
    } else {
      await expect(page.getByRole("link", { name: "Proceed to checkout" })).toBeVisible();
    }
    await assertNoHorizontalOverflow(page);
  });
});
