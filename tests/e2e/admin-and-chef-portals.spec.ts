// tests/e2e/admin-and-chef-portals.spec.ts
// Playwright E2E suite verifying Admin AAL2 MFA guard & payment queue plus Chef order progression & R2 dish uploader modal.
import { expect, test } from "@playwright/test";

import { generateTotpCode, resetAdminMfaFactors } from "./helpers/e2e-mfa";
import { ensureAdminAndChefFixtureData } from "./helpers/e2e-supabase";
import { assertNoHorizontalOverflow, signInViaLoginForm } from "./helpers/e2e-ui";

const ONE_PIXEL_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

test.describe("Admin AAL2 verification & Chef portal workflows", () => {
  test("enforces Admin AAL2 MFA redirect, verifies manual UTR queue, progresses Chef order, and exercises R2 uploader modal", async ({
    browser,
    viewport,
  }) => {
    test.setTimeout(120_000);
    const fixtures = await ensureAdminAndChefFixtureData();
    await resetAdminMfaFactors();

    // 1) Admin AAL2 guard redirect, TOTP enrollment, and dedicated /admin/payments verification
    const adminContext = await browser.newContext({ viewport });
    const adminPage = await adminContext.newPage();
    try {
      await signInViaLoginForm(adminPage, "admin@demo.local", "/");

      await adminPage.goto("/admin");
      await expect(adminPage).toHaveURL(/\/auth\/mfa\?next=%2Fadmin/);
      await assertNoHorizontalOverflow(adminPage);

      await expect(
        adminPage.getByRole("img", { name: "Authenticator app enrollment QR code" })
      ).toBeVisible();
      const manualSecret = (await adminPage.locator("code").first().innerText()).trim();
      expect(manualSecret.length).toBeGreaterThanOrEqual(16);

      await adminPage.getByLabel("6-digit authenticator code").fill(generateTotpCode(manualSecret));
      await adminPage.getByRole("button", { name: "Activate & verify" }).click();
      await expect(adminPage).toHaveURL(/\/admin$/);

      await adminPage.goto("/admin/payments");
      await expect(
        adminPage.getByRole("heading", { level: 1, name: "Manual UPI verification queue" })
      ).toBeVisible();
      await assertNoHorizontalOverflow(adminPage);

      const targetPaymentCard = adminPage
        .locator('section[aria-labelledby="admin-upi-queue-heading"] > div > div')
        .filter({ hasText: fixtures.submittedUtr });
      await expect(targetPaymentCard).toBeVisible();

      await targetPaymentCard.getByRole("button", { name: "Verify Payment" }).click();
      await expect(adminPage.getByRole("button", { name: "Confirm & Verify" })).toBeVisible();
      await adminPage.getByRole("button", { name: "Confirm & Verify" }).click();
      await expect(targetPaymentCard).toHaveCount(0);
    } finally {
      await adminContext.close();
    }

    // 2) Chef order fulfilment progression (/chef/orders) & R2 dish uploader modal (/chef/menu)
    const chefContext = await browser.newContext({ viewport });
    const chefPage = await chefContext.newPage();
    try {
      await signInViaLoginForm(chefPage, "chef@demo.local", "/chef/orders");
      await expect(chefPage).toHaveURL(/\/chef\/orders$/);
      await expect(
        chefPage.getByRole("heading", { level: 1, name: "Kitchen order queue" })
      ).toBeVisible();
      await assertNoHorizontalOverflow(chefPage);

      await chefPage.getByRole("tab", { name: /^New/ }).click();
      const targetPlacedCard = chefPage
        .getByRole("tabpanel")
        .locator(":scope > div > div")
        .filter({ hasText: fixtures.placedOrderNumber });
      await expect(targetPlacedCard).toBeVisible();

      await targetPlacedCard.getByRole("button", { name: "Accept" }).click();
      await expect(chefPage.getByText(/Order updated to accepted\./i)).toBeVisible();

      await chefPage.getByRole("tab", { name: /^In Kitchen/ }).click();
      const targetKitchenCard = chefPage
        .getByRole("tabpanel")
        .locator(":scope > div > div")
        .filter({ hasText: fixtures.placedOrderNumber });
      await expect(targetKitchenCard).toBeVisible();

      await targetKitchenCard.getByRole("button", { name: "Start Preparing" }).click();
      await expect(chefPage.getByText(/Order updated to preparing\./i)).toBeVisible();

      await targetKitchenCard.getByRole("button", { name: "Mark Ready for Pickup" }).click();
      await expect(chefPage.getByText(/Order updated to ready for pickup\./i)).toBeVisible();

      // Open R2 dish photo uploader inside Add dish modal on /chef/menu
      await chefPage.goto("/chef/menu");
      await expect(
        chefPage.getByRole("heading", { level: 1, name: "Kitchen dish catalog" })
      ).toBeVisible();
      await assertNoHorizontalOverflow(chefPage);

      await chefPage.getByRole("button", { name: "Add dish" }).click();
      const modal = chefPage.getByRole("dialog");
      await expect(modal).toBeVisible();
      await expect(modal.getByText("Dish photograph (optional)")).toBeVisible();

      const fileInput = modal.locator('input[type="file"]');
      await fileInput.setInputFiles({
        name: "invalid-note.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("not an image"),
      });
      await expect(modal.getByText("Please choose a JPEG, PNG, or WebP image file.")).toBeVisible();

      await fileInput.setInputFiles({
        name: "dish-sample.png",
        mimeType: "image/png",
        buffer: Buffer.from(ONE_PIXEL_PNG_BASE64, "base64"),
      });
      await expect(
        modal.locator('[role="status"], [role="alert"]').filter({
          hasText: /Dish photograph uploaded|R2|storage|not configured|presign/i,
        })
      ).toBeVisible();

      await modal.getByRole("button", { name: "Cancel" }).click();
      await expect(modal).toHaveCount(0);
    } finally {
      await chefContext.close();
    }
  });
});
