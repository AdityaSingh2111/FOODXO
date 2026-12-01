// tests/e2e/policies-and-refunds.spec.ts
// Playwright E2E verifying footer policy navigation and AAL2 Admin Pro-Rata Refund Calculator across desktop & mobile.
import { expect, test } from "@playwright/test";

import { seedDevDemo } from "../../scripts/seed-dev-demo";

import { generateTotpCode, resetAdminMfaFactors } from "./helpers/e2e-mfa";
import { assertNoHorizontalOverflow, signInViaLoginForm } from "./helpers/e2e-ui";

test.describe("Governance Policy Pages & Admin Pro-Rata Refund Calculator", () => {
  test("navigates via BrandFooter links to /terms, /privacy-policy, /refund-policy, and /food-safety cleanly", async ({
    page,
  }) => {
    await page.goto("/kitchens");
    const footer = page.getByRole("contentinfo");
    await footer.getByRole("link", { name: "Terms" }).click();

    await expect(page).toHaveURL(/\/terms$/);
    await expect(page.getByRole("heading", { level: 1, name: "Terms of Service" })).toBeVisible();
    await expect(page.getByText("8:00 PM IST prior day")).toBeVisible();
    await expect(page.getByText("9:00 AM IST same day")).toBeVisible();
    await expect(page.getByText("4:00 PM IST same day")).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.getByRole("contentinfo").getByRole("link", { name: "Privacy Policy" }).click();
    await expect(page).toHaveURL(/\/privacy-policy$/);
    await expect(page.getByRole("heading", { level: 1, name: "Privacy Policy" })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.getByRole("contentinfo").getByRole("link", { name: "Refund Policy" }).click();
    await expect(page).toHaveURL(/\/refund-policy$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Refund & Cancellation Policy" })
    ).toBeVisible();
    await expect(page.getByText(/3–5 business days/)).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.getByRole("contentinfo").getByRole("link", { name: "Food Safety" }).click();
    await expect(page).toHaveURL(/\/food-safety$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Food Safety & Kitchen Standards" })
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("AAL2 admin opens /admin/refunds, selects active subscription, and recalculates across modes", async ({
    browser,
    viewport,
  }) => {
    test.setTimeout(120_000);
    await seedDevDemo();
    await resetAdminMfaFactors();

    const adminContext = await browser.newContext({ viewport });
    const adminPage = await adminContext.newPage();

    try {
      await signInViaLoginForm(adminPage, "admin@demo.local", "/admin");
      await expect(adminPage).toHaveURL(/\/auth\/mfa/);
      const manualSecret = (await adminPage.locator("code").first().innerText()).trim();
      await adminPage.getByLabel("6-digit authenticator code").fill(generateTotpCode(manualSecret));
      await adminPage.getByRole("button", { name: "Activate & verify" }).click();
      await expect(adminPage).toHaveURL(/\/admin$/, { timeout: 30_000 });

      await adminPage.goto("/admin/refunds", { waitUntil: "networkidle", timeout: 45_000 });
      await expect(
        adminPage.getByRole("heading", {
          level: 2,
          name: "Pro-Rata Subscription Cancellation Refund Calculator",
        })
      ).toBeVisible();

      await adminPage.getByRole("combobox", { name: "Select subscription" }).click();
      await adminPage.getByRole("option", { name: /SUB-DEMO-ACTIVE-001/i }).click();

      const amountDisplay = adminPage.getByTestId("refundable-upi-amount");
      await expect(amountDisplay).toHaveText("₹760");

      await adminPage.getByRole("radio", { name: /Kitchen \/ Platform Failure/i }).click();
      await expect(amountDisplay).toHaveText("₹780");

      await adminPage.getByRole("radio", { name: /Pre-Start/i }).click();
      await expect(amountDisplay).toHaveText("₹885");
      await assertNoHorizontalOverflow(adminPage);
    } finally {
      await adminContext.close();
    }
  });
});
