// tests/e2e/partner-and-prep.spec.ts
// Playwright E2E suite verifying /partner guidelines, /partner/apply 4-step wizard + KYC tracker, and /chef/prep delivery.
import { expect, test } from "@playwright/test";

import { resolveSeedEnv, seedDevDemo } from "../../scripts/seed-dev-demo";

import { createE2EClient, resolveE2EUserIdByEmail } from "./helpers/e2e-mfa";
import { assertNoHorizontalOverflow, signInViaLoginForm } from "./helpers/e2e-ui";

test.describe("Chef Partner Onboarding (/partner) & Daily Batch Prep Sheet (/chef/prep)", () => {
  test("walks through /partner -> /partner/apply wizard to KYC tracker and marks Today tiffin delivered on /chef/prep", async ({
    browser,
    viewport,
  }) => {
    test.setTimeout(120_000);
    await seedDevDemo();
    const env = resolveSeedEnv();
    const svc = createE2EClient(env.url, env.serviceRoleKey);
    const customerId = await resolveE2EUserIdByEmail(svc, "customer@demo.local");
    await svc.from("chef_onboarding_applications").delete().eq("user_id", customerId);

    // 1) Public /partner showcase -> /partner/apply wizard -> Live KYC Status Tracker
    const applicantContext = await browser.newContext({ viewport });
    const applicantPage = await applicantContext.newPage();
    try {
      await applicantPage.goto("/partner");
      await expect(
        applicantPage.getByRole("heading", { level: 1, name: /Share your home cooking/i })
      ).toBeVisible();
      await expect(
        applicantPage.getByRole("heading", { name: /Hygiene, FSSAI & Packaging Guidelines/i })
      ).toBeVisible();
      await assertNoHorizontalOverflow(applicantPage);

      await applicantPage.getByRole("link", { name: "Apply as a Home Chef" }).click();
      await expect(applicantPage).toHaveURL(/\/auth\/login\?next=%2Fpartner%2Fapply/);

      await signInViaLoginForm(applicantPage, "customer@demo.local");
      await applicantPage.goto("/partner/apply", { waitUntil: "networkidle", timeout: 45_000 });
      await expect(applicantPage).toHaveURL(/\/partner\/apply$/, { timeout: 30_000 });

      await applicantPage.getByLabel("Kitchen name").fill("Meenakshi E2E Rasoi");
      await applicantPage.getByLabel("14-digit FSSAI registration number").fill("13326099004567");
      await applicantPage.getByLabel("Kitchen street address").fill("42 Rose Garden Avenue");
      await applicantPage
        .getByLabel("Specialty cuisine & daily menu summary")
        .fill("Fresh morning tiffins, dal, and rotis");
      await applicantPage.getByLabel("Full Legal Name (as on Govt ID)").fill("Meenakshi Devi");
      await applicantPage.getByLabel("Gender").selectOption("female");
      await applicantPage.getByLabel("Date of Birth").fill("1989-07-15");
      await applicantPage.getByLabel("Private Mobile Number").fill("9876543210");
      await applicantPage.getByRole("button", { name: "Continue to Guidelines" }).click();

      const continueToKyc = applicantPage.getByRole("button", { name: "Continue to KYC Upload" });
      await expect(continueToKyc).toBeDisabled();
      for (const box of await applicantPage.getByRole("checkbox").all()) {
        await box.check();
      }
      await expect(continueToKyc).toBeEnabled();
      await continueToKyc.click();

      await applicantPage.getByRole("button", { name: "Review Application" }).click();
      await applicantPage.getByRole("button", { name: "Submit Application" }).click();

      await expect(applicantPage.getByText("Submitted · Under review")).toBeVisible();
      await expect(applicantPage.getByText("1. Submitted")).toBeVisible();
      await expect(applicantPage.getByText("2. Under Review")).toBeVisible();
      await assertNoHorizontalOverflow(applicantPage);
    } finally {
      await applicantContext.close();
      await svc.from("chef_onboarding_applications").delete().eq("user_id", customerId);
    }

    // 2) Chef Daily Batch Prep Sheet (/chef/prep) -> Today Lunch batch & Mark Delivered
    const chefContext = await browser.newContext({ viewport });
    const chefPage = await chefContext.newPage();
    try {
      await signInViaLoginForm(chefPage, "chef@demo.local");
      await chefPage.goto("/chef/prep", { waitUntil: "networkidle", timeout: 45_000 });
      await expect(chefPage).toHaveURL(/\/chef\/prep$/, { timeout: 30_000 });
      await expect(
        chefPage.getByRole("heading", { level: 1, name: "Daily Batch Prep Sheet" })
      ).toBeVisible();
      await expect(chefPage.getByText("SUB-DEMO-TODAY-001")).toBeVisible();
      await expect(chefPage.getByText("Skipped Today")).toBeVisible();
      await assertNoHorizontalOverflow(chefPage);

      const deliverRow = chefPage
        .locator("[data-prep-meal-id]")
        .filter({ hasText: "SUB-DEMO-TODAY-001" });
      await deliverRow.getByRole("button", { name: "Mark Delivered" }).click();
      await expect(deliverRow.getByText("Delivered", { exact: true })).toBeVisible();
      await assertNoHorizontalOverflow(chefPage);
    } finally {
      await chefContext.close();
      await seedDevDemo();
    }
  });
});
