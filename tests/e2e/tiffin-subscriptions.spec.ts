// tests/e2e/tiffin-subscriptions.spec.ts
// Playwright E2E suite verifying storefront tiffin plan subscription, upfront UPI UTR, AAL2 verify, and skip rollover.
import { expect, test } from "@playwright/test";

import { resolveSeedEnv } from "../../scripts/seed-dev-demo";

import { createE2EClient, generateTotpCode, resetAdminMfaFactors } from "./helpers/e2e-mfa";
import {
  assertNoHorizontalOverflow,
  generateUnique12DigitUtr,
  signInViaLoginForm,
} from "./helpers/e2e-ui";

test.describe("Tiffin Subscription Engine (Plans, Upfront UPI, Admin Verify & Skip Rollover)", () => {
  test("customer subscribes to 3-Day Trial, submits UTR, admin activates via AAL2, and skip rolls meal over", async ({
    browser,
    viewport,
  }) => {
    test.setTimeout(120_000);
    const env = resolveSeedEnv();
    const svc = createE2EClient(env.url, env.serviceRoleKey);
    const createdSubIds: string[] = [];
    const utr = generateUnique12DigitUtr();
    await resetAdminMfaFactors();

    const customerContext = await browser.newContext({ viewport });
    const customerPage = await customerContext.newPage();

    try {
      await signInViaLoginForm(customerPage, "customer@demo.local", "/kitchens/tiffin-ghar-demo");
      await expect(customerPage).toHaveURL(/\/kitchens\/tiffin-ghar-demo/);

      // Single Meals tab must stay default; switch to Daily Tiffins
      const tiffinTab = customerPage.getByRole("tab", { name: /Daily Tiffins/i });
      await expect(tiffinTab).toBeVisible({ timeout: 30_000 });
      await tiffinTab.click();
      await expect(
        customerPage.getByRole("heading", { name: "3-Day Trial Lunch Tiffin" })
      ).toBeVisible();
      await assertNoHorizontalOverflow(customerPage);

      // Select 3-Day Trial and submit subscription modal
      await customerPage.getByRole("button", { name: /Subscribe — ₹420/i }).click();

      const modal = customerPage.getByRole("dialog");
      await expect(modal).toBeVisible();
      await modal.getByRole("button", { name: "Continue to UPI Payment" }).click();

      await expect(customerPage).toHaveURL(/\/subscriptions\/[0-9a-f-]{36}$/, { timeout: 35_000 });
      const subIdMatch = customerPage.url().match(/\/subscriptions\/([0-9a-f-]{36})$/);
      const subscriptionId = subIdMatch?.[1] ?? "";
      expect(subscriptionId).toBeTruthy();
      createdSubIds.push(subscriptionId);

      // Submit 12-digit UTR upfront
      await expect(
        customerPage.getByRole("heading", { name: "Complete upfront UPI payment" })
      ).toBeVisible();
      await customerPage.getByLabel("Enter 12-digit UPI UTR number").fill(utr);
      await customerPage.getByRole("button", { name: "Submit 12-Digit UTR" }).click();
      await expect(
        customerPage.getByText("UTR Submitted — Pending Admin Verification")
      ).toBeVisible();
      await assertNoHorizontalOverflow(customerPage);

      // Admin AAL2 MFA login & subscription UPI activation
      const adminContext = await browser.newContext({ viewport });
      const adminPage = await adminContext.newPage();
      try {
        await signInViaLoginForm(adminPage, "admin@demo.local", "/admin");
        await expect(adminPage).toHaveURL(/\/auth\/mfa/);
        const manualSecret = (await adminPage.locator("code").first().innerText()).trim();
        await adminPage
          .getByLabel("6-digit authenticator code")
          .fill(generateTotpCode(manualSecret));
        await adminPage.getByRole("button", { name: "Activate & verify" }).click();
        await expect(adminPage).toHaveURL(/\/admin$/);

        await adminPage.goto("/admin/payments");
        await assertNoHorizontalOverflow(adminPage);

        const targetSubCard = adminPage
          .locator('section[aria-labelledby="admin-subscription-upi-queue-heading"] > div > div')
          .filter({ hasText: utr });
        await expect(targetSubCard).toBeVisible();
        await targetSubCard.getByRole("button", { name: "Verify & Activate" }).click();
        await adminPage.getByRole("button", { name: "Confirm activation" }).click();
        await expect(targetSubCard).toHaveCount(0);
      } finally {
        await adminContext.close();
      }

      // Reload customer subscription detail -> Active + 1-tap Skip Meal rollover
      await customerPage.reload({ waitUntil: "networkidle" });
      await expect(customerPage.getByText("Active plan")).toBeVisible();
      await expect(customerPage.getByText("3 upcoming")).toBeVisible();

      const skipButtons = customerPage.getByRole("button", { name: "Skip Meal" });
      await expect(skipButtons).toHaveCount(3);
      await skipButtons.first().click();

      await expect(customerPage.getByText("Skipped · Rolled Over")).toBeVisible();
      await expect(customerPage.getByText("3 upcoming")).toBeVisible();
      await expect(customerPage.getByRole("button", { name: "Restore Meal" })).toBeVisible();
      await assertNoHorizontalOverflow(customerPage);
    } finally {
      await customerContext.close();
      if (createdSubIds.length > 0) {
        await svc.from("tiffin_subscriptions").delete().in("id", createdSubIds);
      }
    }
  });
});
