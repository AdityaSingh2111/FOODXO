// tests/e2e/admin-ops-command-center.spec.ts
// Playwright E2E suite verifying AAL2 Admin /admin Command Center, /admin/partners KYC review, and /admin/demand radar.
import { expect, test } from "@playwright/test";

import { seedDevDemo } from "../../scripts/seed-dev-demo";

import { generateTotpCode, resetAdminMfaFactors } from "./helpers/e2e-mfa";
import { assertNoHorizontalOverflow, signInViaLoginForm } from "./helpers/e2e-ui";

test.describe("Admin Ops Command Center (/admin, /admin/partners, /admin/demand)", () => {
  test("verifies live KPIs, reviews seeded partner KYC with Request Changes validation, and inspects Demand Radar", async ({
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

      await expect(
        adminPage.getByRole("heading", { level: 1, name: "Live Ops Command Center" })
      ).toBeVisible();
      await expect(adminPage.getByText("Active Tiffins")).toBeVisible();
      await expect(adminPage.getByText("Today's Meals")).toBeVisible();
      await expect(adminPage.getByText("Chef KYC Queue")).toBeVisible();
      await expect(adminPage.getByText("Demand Radar")).toBeVisible();
      await assertNoHorizontalOverflow(adminPage);

      // Navigate to /admin/partners KYC Queue
      await adminPage.goto("/admin/partners", { waitUntil: "networkidle", timeout: 45_000 });
      await expect(
        adminPage.getByRole("heading", { level: 1, name: "Chef KYC Review Queue" })
      ).toBeVisible();
      const targetCard = adminPage
        .locator("[data-partner-app-id]")
        .filter({ hasText: "Annapurna Ghar Kitchen" });
      await expect(targetCard).toBeVisible();
      await expect(targetCard.getByText(/5\/5 Guidelines Signed Off/)).toBeVisible();
      await assertNoHorizontalOverflow(adminPage);

      // Test feedback note guard and Request Changes flow
      await targetCard.getByRole("button", { name: "Request Changes" }).click();
      await expect(targetCard.getByRole("alert")).toContainText("at least 3 characters");
      await targetCard
        .getByLabel(/Reviewer feedback note/i)
        .fill("Please upload clearer kitchen workspace photo");
      await targetCard.getByRole("button", { name: "Request Changes" }).click();

      await adminPage.getByRole("tab", { name: /Changes Requested/i }).click();
      await expect(adminPage.getByText("Annapurna Ghar Kitchen (Pending Review)")).toBeVisible();
      await assertNoHorizontalOverflow(adminPage);

      // Navigate to /admin/demand GPS Radar
      await adminPage.goto("/admin/demand", { waitUntil: "networkidle", timeout: 45_000 });
      await expect(
        adminPage.getByRole("heading", { level: 1, name: "GPS Demand Radar" })
      ).toBeVisible();
      await expect(adminPage.getByText("Total Unserved Pings")).toBeVisible();
      if ((viewport?.width ?? 1440) >= 768) {
        await expect(
          adminPage.getByRole("cell", { name: "West Corridor Block A" }).first()
        ).toBeVisible();
        await expect(adminPage.getByRole("cell", { name: "110058" }).first()).toBeVisible();
        await expect(
          adminPage
            .getByRole("link", { name: /Open West Corridor Block A on OpenStreetMap/i })
            .first()
        ).toBeVisible();
      } else {
        await expect(
          adminPage.locator("p", { hasText: "West Corridor Block A" }).first()
        ).toBeVisible();
        await expect(adminPage.getByText(/PIN:\s*110058/).first()).toBeVisible();
        await expect(
          adminPage.getByRole("link", { name: /Open on OpenStreetMap/i }).first()
        ).toBeVisible();
      }
      await assertNoHorizontalOverflow(adminPage);
    } finally {
      await adminContext.close();
      await seedDevDemo();
    }
  });
});
