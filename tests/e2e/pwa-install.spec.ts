// tests/e2e/pwa-install.spec.ts
// Playwright E2E verifying zero initial auto-banner interference and footer Install App -> guide sheet across viewports.
import { expect, test } from "@playwright/test";

import { brandConfig } from "../../src/config/brand";

import { assertNoHorizontalOverflow } from "./helpers/e2e-ui";

test.describe("Prompt 18-A PWA Install Experience & Footer Trigger", () => {
  test("does not block initial first paint at t=0, opens responsive Install Guide from BrandFooter, and closes cleanly", async ({
    page,
    viewport,
  }) => {
    const isMobile = (viewport?.width ?? 1440) < 768;

    await page.goto("/");
    await expect(page.getByRole("link", { name: "Order Fresh Meals" })).toBeVisible();

    // Auto-banner MUST NOT appear on initial load at t = 0.
    await expect(page.getByTestId("pwa-install-banner")).toHaveCount(0);
    await assertNoHorizontalOverflow(page);

    const footer = page.getByRole("contentinfo");
    const installTrigger = footer.getByRole("button", { name: "Install App" });
    await installTrigger.scrollIntoViewIfNeeded();
    await expect(installTrigger).toBeVisible();

    const triggerBox = await installTrigger.boundingBox();
    expect(triggerBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    await installTrigger.click();

    const guideDialog = page.getByRole("dialog");
    await expect(guideDialog).toBeVisible();
    await expect(guideDialog).toContainText(`Install ${brandConfig.name}`);
    await expect(guideDialog).toContainText(/1-tap meal ordering/i);
    await expect(guideDialog).toContainText(/Install app|Add to Home Screen/i);
    await assertNoHorizontalOverflow(page);

    const closeBtn = guideDialog.getByRole("button", {
      name: isMobile ? "Close sheet" : "Close dialog",
    });
    const closeBox = await closeBtn.boundingBox();
    expect(closeBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await closeBtn.click();

    await expect(page.getByRole("dialog")).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
  });
});
