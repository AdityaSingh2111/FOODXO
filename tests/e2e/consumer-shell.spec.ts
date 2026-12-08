// tests/e2e/consumer-shell.spec.ts
// Playwright E2E verifying route-aware MobileBottomNav, collapsing header, food-first homepage,
// craving chips rail, 2-column footer, and 44px+ targets across 1440x900, 390x844, and 360x800.
import { expect, test } from "@playwright/test";

import { brandConfig } from "../../src/config/brand";

import { assertNoHorizontalOverflow } from "./helpers/e2e-ui";

test.describe("Prompt 19-A & 19-B Flagship Consumer Shell & Food-First Discovery", () => {
  test("verifies food-first homepage, craving chips, collapsing header, route-aware nav, and 2-column footer", async ({
    page,
    viewport,
  }) => {
    const isMobile = (viewport?.width ?? 1440) < 1024;

    await page.goto("/");
    await expect(page.getByTestId("app-launch-splash")).toHaveCount(0, { timeout: 5_000 });
    await assertNoHorizontalOverflow(page);

    const locationTrigger = page.getByTestId("header-location-pill");
    await expect(locationTrigger).toBeVisible();
    await expect(locationTrigger).toContainText(/Select (your location|Area)/i);
    expect((await locationTrigger.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);

    const searchInput = page.getByRole("searchbox", { name: "Search dishes or kitchens" });
    await expect(searchInput).toBeVisible();
    expect((await searchInput.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);

    // Food-first homepage order: CravingChipsRail + Kitchens shelf appear cleanly above trust strip
    const chipsRail = page.getByTestId("craving-chips-rail");
    await expect(chipsRail).toBeVisible();
    const tiffinsChip = chipsRail.getByRole("link", { name: "Daily Tiffins" });
    expect((await tiffinsChip.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);

    const kitchensHeading = page.getByRole("heading", {
      name: /Open & Cooking|Popular home kitchens|Kitchens near/,
    });
    const trustText = page.getByText("FSSAI Verified Kitchens");
    const kitchensBox = await kitchensHeading.boundingBox();
    const trustBox = await trustText.boundingBox();
    expect(kitchensBox?.y ?? 0).toBeLessThan(trustBox?.y ?? 0);

    const mobileNav = page.getByRole("navigation", { name: "Mobile navigation" });
    if (isMobile) {
      await expect(mobileNav).toBeVisible();
      const navLinks = mobileNav.getByRole("link");
      await expect(navLinks).toHaveCount(5);
      for (const [label, href] of [
        ["Home", "/"],
        ["Kitchens", "/kitchens"],
        ["Tiffins", "/subscriptions"],
        ["Orders", "/orders"],
        ["Wallet", "/wallet"],
      ] as const) {
        const link = mobileNav.getByRole("link", { name: label });
        await expect(link).toHaveAttribute("href", href);
        expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
      await expect(mobileNav).toHaveAttribute("data-compact", "false");
      await page.evaluate(() => {
        document.body.style.minHeight = "2000px";
        window.scrollTo(0, 0);
        const row1 = document.querySelector('[data-testid="header-row-1"]');
        const win = window as unknown as {
          __headerCollapseTransitions?: string[];
          __initialDocHeight?: number;
        };
        win.__headerCollapseTransitions = [];
        win.__initialDocHeight = document.documentElement.scrollHeight;
        if (row1) {
          new MutationObserver(() => {
            win.__headerCollapseTransitions?.push(row1.getAttribute("data-collapsed") ?? "");
          }).observe(row1, { attributes: true, attributeFilter: ["data-collapsed"] });
        }
      });
      for (let step = 0; step < 8; step += 1) {
        await page.mouse.wheel(0, 25);
        await page.waitForTimeout(45);
      }
      await page.waitForTimeout(250);
      await expect(page.getByTestId("header-row-1")).toHaveAttribute("data-collapsed", "true");
      await expect(mobileNav).toHaveAttribute("data-compact", "true");
      const scrollStats = await page.evaluate(() => {
        const win = window as unknown as {
          __headerCollapseTransitions?: string[];
          __initialDocHeight?: number;
        };
        return {
          transitions: win.__headerCollapseTransitions ?? [],
          initialDocHeight: win.__initialDocHeight ?? 0,
          currentDocHeight: document.documentElement.scrollHeight,
        };
      });
      expect(scrollStats.transitions).toEqual(["true"]);
      expect(scrollStats.currentDocHeight).toBe(scrollStats.initialDocHeight);

      await page.evaluate(() => window.scrollTo(0, 80));
      await expect(page.getByTestId("header-row-1")).toHaveAttribute("data-collapsed", "false");
      await page.evaluate(() => window.scrollTo(0, 20));
      await expect(mobileNav).toHaveAttribute("data-compact", "false");
    } else {
      await expect(mobileNav).toBeHidden();
      for (const label of ["Home", "Kitchens", "Tiffins", "Orders"]) {
        await expect(
          page
            .getByRole("navigation", { name: "Primary discovery navigation" })
            .getByRole("link", { name: label })
        ).toBeVisible();
      }
    }

    const footer = page.getByRole("contentinfo");
    await footer.scrollIntoViewIfNeeded();
    for (const [label, href] of [
      [`${brandConfig.name} home`, "/"],
      ["Home Kitchens", "/kitchens"],
      ["Daily Tiffins", "/tiffins"],
      ["Help & Support", "/support"],
      [`Cook with ${brandConfig.name}`, "/partner"],
      ["Terms", "/terms"],
      ["Privacy Policy", "/privacy-policy"],
      ["Refund Policy", "/refund-policy"],
      ["Food Safety", "/food-safety"],
    ] as const) {
      const link = footer.getByRole("link", { name: label });
      await expect(link).toHaveAttribute("href", href);
      expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    await assertNoHorizontalOverflow(page);

    if (isMobile) {
      await page.setViewportSize({ width: 360, height: 800 });
      await assertNoHorizontalOverflow(page);
      await page.setViewportSize({ width: 390, height: 844 });
    }

    // CravingChipsRail navigates cleanly to filtered /kitchens
    await page.goto("/");
    await page
      .getByTestId("craving-chips-rail")
      .getByRole("link", { name: "Daily Tiffins" })
      .click();
    await expect(page).toHaveURL(/\/kitchens\?tiffin=1$/);
    await expect(page.getByRole("heading", { level: 1, name: "Home Kitchens" })).toHaveCount(1);
    await assertNoHorizontalOverflow(page);

    // Deep routes hide MobileBottomNav cleanly
    await page.goto("/support");
    await expect(page.getByRole("heading", { level: 1, name: "Help & Support Hub" })).toBeVisible();
    await expect(mobileNav).toHaveCount(0);
    await assertNoHorizontalOverflow(page);

    await page.goto("/kitchens");
    await expect(page.getByRole("heading", { level: 1, name: "Home Kitchens" })).toHaveCount(1);
    if (isMobile) {
      await expect(mobileNav).toBeVisible();
    }
    const firstCardLink = page.getByTestId("kitchen-card").first().getByRole("link").first();
    if ((await firstCardLink.count()) > 0) {
      await firstCardLink.click();
      await expect(page).toHaveURL(/\/kitchens\/.+/);
      await expect(mobileNav).toHaveCount(0);
      await assertNoHorizontalOverflow(page);

      await page.evaluate(() => {
        document.body.style.minHeight = "2000px";
        window.scrollTo(0, 360);
      });
      const backToKitchens = page.getByRole("link", { name: "Back to kitchens" });
      await expect(backToKitchens).toBeVisible();
      expect((await backToKitchens.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);

      const addDishBtn = page.getByRole("button", { name: /^Add / }).first();
      if ((await addDishBtn.count()) > 0 && (await addDishBtn.isEnabled())) {
        expect((await addDishBtn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
        await addDishBtn.click();
        await expect(
          page.getByRole("button", { name: /^Decrease quantity for / }).first()
        ).toBeVisible();
        if (isMobile) {
          const bagBar = page.getByRole("region", { name: "Mobile order bag bar" });
          await expect(bagBar).toBeVisible();
          await expect(bagBar.getByRole("button", { name: "View Bag" })).toBeVisible();
        }
      }
      await assertNoHorizontalOverflow(page);
    }
  });
});
