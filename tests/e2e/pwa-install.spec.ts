// tests/e2e/pwa-install.spec.ts
// Playwright E2E verifying terracotta splash morph-out, manifest alignment, SSR iOS startup links,
// zero initial auto-banner interference, and footer Install App -> guide sheet across viewports.
import { expect, test } from "@playwright/test";

import { brandConfig } from "../../src/config/brand";

import { assertNoHorizontalOverflow } from "./helpers/e2e-ui";

test.describe("Prompt 18-A & 18-B PWA Splash, Manifest & Install Experience", () => {
  test("renders Frame-0 SSR terracotta splash, aligns manifest background_color, unmounts cleanly under 2s, and keeps home interactive", async ({
    page,
    request,
  }) => {
    const manifestResponse = await request.get("/manifest.webmanifest");
    expect(manifestResponse.ok()).toBe(true);
    const manifestJson = (await manifestResponse.json()) as {
      readonly theme_color?: string;
      readonly background_color?: string;
    };
    expect(manifestJson.theme_color).toBe(brandConfig.theme.themeColor);
    expect(manifestJson.background_color).toBe(brandConfig.theme.themeColor);

    const htmlResponse = await request.get("/");
    expect(htmlResponse.ok()).toBe(true);
    const ssrHtml = await htmlResponse.text();
    expect(ssrHtml).toContain('data-testid="app-launch-splash"');
    expect(ssrHtml).toContain('name="apple-mobile-web-app-capable" content="yes"');
    expect(ssrHtml).toContain('rel="apple-touch-startup-image"');

    await page.goto("/");
    await expect(page.getByRole("link", { name: "Order Fresh Meals" })).toBeVisible();
    await expect(page.getByTestId("app-launch-splash")).toHaveCount(0, { timeout: 2_000 });
    await assertNoHorizontalOverflow(page);

    // Reloading in the same tab fast-exits and leaves the page unobstructed.
    await page.reload();
    await expect(page.getByTestId("app-launch-splash")).toHaveCount(0, { timeout: 2_000 });
    await expect(page.getByRole("link", { name: "Order Fresh Meals" })).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("does not block initial first paint at t=0, opens responsive Install Guide from BrandFooter, and closes cleanly", async ({
    page,
    viewport,
  }) => {
    const isMobile = (viewport?.width ?? 1440) < 768;

    await page.goto("/");
    await expect(page.getByRole("link", { name: "Order Fresh Meals" })).toBeVisible();
    await expect(page.getByTestId("app-launch-splash")).toHaveCount(0, { timeout: 2_000 });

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
