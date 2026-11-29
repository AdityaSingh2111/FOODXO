// tests/e2e/location-engine.spec.ts
// Playwright E2E suite verifying 1-tap GPS detection, PostGIS distance badges, and unserviceable waitlist flow.
import { expect, test } from "@playwright/test";

import { assertNoHorizontalOverflow } from "./helpers/e2e-ui";

test.describe("Device Location Engine (GPS, Distance Badges & Waitlist)", () => {
  test("1-tap Use Current Location near demo kitchen shows distance badges on /kitchens with zero overflow", async ({
    context,
    page,
  }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 28.6229, longitude: 77.218 });

    await page.goto("/");

    const locationPill = page.getByTestId("header-location-pill");
    await expect(locationPill).toBeVisible();
    await locationPill.click();

    const useGpsBtn = page.getByRole("button", { name: "Use Current Location" });
    await expect(useGpsBtn).toBeVisible();
    await useGpsBtn.click();

    await expect(page).toHaveURL(/\/kitchens\?lat=28\.622900&lng=77\.218000/);
    await expect(page.getByRole("heading", { name: "Tiffin Ghar Kitchen" })).toBeVisible();

    const distanceBadge = page.getByTestId("kitchen-distance-badge").first();
    await expect(distanceBadge).toBeVisible();
    await expect(distanceBadge).toHaveText(/\d+\.\d km away/);

    await assertNoHorizontalOverflow(page);
  });

  test("far-away geolocation shows UnserviceableAreaCard and submits demand waitlist cleanly", async ({
    context,
    page,
  }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 19.076, longitude: 72.8777 });

    await page.goto("/kitchens");

    await page.getByTestId("header-location-pill").click();
    await page.getByRole("button", { name: "Use Current Location" }).click();

    await expect(page).toHaveURL(/\/kitchens\?lat=19\.076000&lng=72\.877700/);
    await expect(
      page.getByRole("heading", {
        name: /We aren't delivering to .* yet — request kitchens here!/i,
      })
    ).toBeVisible();

    await page.getByLabel("Email address for launch alert").fill("e2e-waitlist@example.test");
    await page.getByRole("button", { name: "Notify Me When We Launch" }).click();

    await expect(page.getByRole("status")).toContainText("Request saved!");
    await expect(page.getByRole("link", { name: "Browse All Active Areas" })).toBeVisible();

    await assertNoHorizontalOverflow(page);
  });
});
