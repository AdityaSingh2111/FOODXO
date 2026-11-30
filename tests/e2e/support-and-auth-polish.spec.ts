// tests/e2e/support-and-auth-polish.spec.ts
// Playwright E2E verifying footer -> /support FAQ hub, 44px+ touch targets, and auth Back navigation.
import { expect, test } from "@playwright/test";

import { assertNoHorizontalOverflow } from "./helpers/e2e-ui";

test.describe("Prompt 17-C Support Hub & Auth Experience Polish", () => {
  test("navigates via BrandFooter Help & Support to /support, expands IST cut-off FAQ, and verifies 44px+ targets", async ({
    page,
  }) => {
    await page.goto("/");

    const helpLink = page.getByRole("contentinfo").getByRole("link", { name: "Help & Support" });
    await expect(helpLink).toBeVisible();
    await helpLink.click();

    await expect(page).toHaveURL(/\/support$/);
    await expect(page.getByRole("heading", { level: 1, name: "Help & Support Hub" })).toBeVisible();
    await expect(page.getByText("7:00 AM – 10:00 PM IST, Everyday", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "View your orders" })).toHaveAttribute(
      "href",
      "/orders"
    );
    await expect(page.getByRole("link", { name: "Manage My Tiffins" })).toHaveAttribute(
      "href",
      "/subscriptions"
    );
    await expect(page.getByRole("link", { name: "Partner with us" })).toHaveAttribute(
      "href",
      "/partner"
    );

    const faqTrigger = page.getByRole("button", { name: /IST cut-off times/i });
    const faqBox = await faqTrigger.boundingBox();
    expect(faqBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    const ordersBtnBox = await page.getByRole("link", { name: "View your orders" }).boundingBox();
    expect(ordersBtnBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    await faqTrigger.click();
    await expect(faqTrigger).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText("8:00 PM IST prior day")).toBeVisible();
    await expect(page.getByText("9:00 AM IST same day")).toBeVisible();
    await expect(page.getByText("4:00 PM IST same day")).toBeVisible();

    await assertNoHorizontalOverflow(page);
  });

  test("verifies >= 44px Back button, policy/help links, and clean back navigation on /auth/login and /auth/signup", async ({
    page,
  }) => {
    // 1. Same-origin referrer history navigation from /kitchens -> /auth/login -> Back -> /kitchens
    await page.goto("/kitchens");
    await page.goto("/auth/login", { referer: page.url() });
    await expect(page).toHaveURL(/\/auth\/login$/);

    const loginBackBtn = page.getByRole("button", { name: "Back" });
    await expect(loginBackBtn).toBeVisible();
    const loginBackBox = await loginBackBtn.boundingBox();
    expect(loginBackBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await expect(page.getByRole("link", { name: "Need help?" })).toHaveAttribute(
      "href",
      "/support"
    );
    await assertNoHorizontalOverflow(page);

    await loginBackBtn.click();
    await expect(page).toHaveURL(/\/kitchens$/);

    // 2. Direct visit to /auth/signup without referrer -> Back falls back cleanly to /
    const freshPage = await page.context().newPage();
    try {
      await freshPage.goto("/auth/signup");
      const signupBackBtn = freshPage.getByRole("button", { name: "Back" });
      await expect(signupBackBtn).toBeVisible();
      const signupBackBox = await signupBackBtn.boundingBox();
      expect(signupBackBox?.height ?? 0).toBeGreaterThanOrEqual(44);
      await expect(freshPage.getByRole("link", { name: "Terms" })).toHaveAttribute(
        "href",
        "/terms"
      );
      await expect(freshPage.getByRole("link", { name: "Refund Policy" })).toHaveAttribute(
        "href",
        "/refund-policy"
      );
      await expect(freshPage.getByRole("link", { name: "Need help?" })).toHaveAttribute(
        "href",
        "/support"
      );
      await assertNoHorizontalOverflow(freshPage);

      await signupBackBtn.click();
      await expect(freshPage).toHaveURL(/\/$/);
    } finally {
      await freshPage.close();
    }
  });
});
