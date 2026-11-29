// tests/e2e/helpers/e2e-ui.ts
// Browser sign-in, responsive layout checks, and unique 12-digit UTR generators for Playwright E2E specs.
import { expect } from "@playwright/test";

import { DEMO_PASSWORD } from "../../../scripts/seed-dev-demo";

import type { Page } from "@playwright/test";

/**
 * Generates a collision-resistant 12-digit numeric UTR reference for manual UPI flows.
 */
export function generateUnique12DigitUtr(): string {
  const lead = String(Math.floor(1 + Math.random() * 9));
  const millisSuffix = Date.now().toString().slice(-7).padStart(7, "0");
  const randSuffix = String(Math.floor(1000 + Math.random() * 9000));
  return `${lead}${millisSuffix}${randSuffix}`;
}

/**
 * Signs in via `/auth/login` using password credentials and waits for post-login navigation.
 */
export async function signInViaLoginForm(
  page: Page,
  email: string,
  nextPath?: string
): Promise<void> {
  const loginUrl = nextPath ? `/auth/login?next=${encodeURIComponent(nextPath)}` : "/auth/login";
  await page.goto(loginUrl);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/auth\/login/);
}

/**
 * Verifies the active viewport suffers zero horizontal overflow beyond a 1px subpixel tolerance.
 */
export async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const expectedWidth = page.viewportSize()?.width;
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  const ceiling = expectedWidth ?? overflow.innerWidth;
  expect(overflow.scrollWidth).toBeLessThanOrEqual(ceiling + 1);
}
