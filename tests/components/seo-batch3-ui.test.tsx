// @vitest-environment jsdom
// tests/components/seo-batch3-ui.test.tsx
// Verifies accessibility and enriched pincodes, dishes, 4-level breadcrumbs, and rotating tiffin previews in SeoHubView.

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { SeoHubView } from "@/features/discovery/seo-hub-view";
import { buildLocalityEnrichmentProfile } from "@/lib/seo/locality-enrichment";
import { buildTiffinHubCopy } from "@/lib/seo/locality-seo-copy";

import { STREAMING_SAMPLE_KITCHEN } from "../unit/helpers/streaming-ssr-fixtures";

import type { DiscoveryKitchenSummary } from "@/lib/domain/kitchen-discovery";

function makeUiSampleKitchen(
  overrides: Partial<DiscoveryKitchenSummary> = {}
): DiscoveryKitchenSummary {
  return {
    id: STREAMING_SAMPLE_KITCHEN.id,
    slug: STREAMING_SAMPLE_KITCHEN.slug,
    displayName: STREAMING_SAMPLE_KITCHEN.displayName,
    description: STREAMING_SAMPLE_KITCHEN.description,
    localityId: STREAMING_SAMPLE_KITCHEN.localityId,
    localityName: STREAMING_SAMPLE_KITCHEN.localityName,
    isAcceptingOrders: STREAMING_SAMPLE_KITCHEN.isAcceptingOrders,
    fssaiNumber: STREAMING_SAMPLE_KITCHEN.fssaiNumber,
    distanceKm: STREAMING_SAMPLE_KITCHEN.distanceKm,
    nextSlotLabel: STREAMING_SAMPLE_KITCHEN.nextSlotLabel,
    nextCutoffAt: STREAMING_SAMPLE_KITCHEN.nextCutoffAt,
    openSlots: ["lunch"],
    coverImageUrl: STREAMING_SAMPLE_KITCHEN.coverImageUrl,
    isPureVeg: STREAMING_SAMPLE_KITCHEN.isPureVeg,
    isVerifiedChef: STREAMING_SAMPLE_KITCHEN.isVerifiedChef,
    dietaryTypes: ["veg"],
    hasTiffinPlans: false,
    lowestPerMealPaise: STREAMING_SAMPLE_KITCHEN.lowestPerMealPaise,
    weeklyMenuPreview: null,
    searchableDishes: ["Dal Tadka"],
    avgRating: STREAMING_SAMPLE_KITCHEN.avgRating,
    reviewCount: STREAMING_SAMPLE_KITCHEN.reviewCount,
    reliabilityScore: STREAMING_SAMPLE_KITCHEN.reliabilityScore,
    ...overrides,
  };
}

describe("Batch SEO-3 Enriched Tiffin Hub Accessibility & UI Parity", () => {
  afterEach(cleanup);

  it("renders enriched pincodes, popular dishes, 4-level breadcrumbs, and rotating tiffin previews with 0 axe violations", async () => {
    const kitchens: DiscoveryKitchenSummary[] = [
      makeUiSampleKitchen({
        hasTiffinPlans: true,
        lowestPerMealPaise: 11500,
        searchableDishes: ["Rajma Chawal", "Paneer Bhurji"],
        openSlots: ["lunch", "dinner"],
        weeklyMenuPreview: {
          planName: "Ghar Ka Dabba",
          mealSlot: "lunch",
          serviceDays: "weekdays_6d",
          menu: {
            mon: "Dal Tadka & 4 Phulkas",
            tue: "Rajma Chawal",
            wed: "Palak Paneer",
            thu: "Chole & Jeera Rice",
            fri: "Aloo Gobhi",
            sat: "Kadhi Pakora",
            sun: "Special Thali",
          },
        },
      }),
    ];
    const enrichment = buildLocalityEnrichmentProfile({
      localitySlug: "dwarka",
      localityName: "Dwarka",
      cityName: "New Delhi",
      pincodes: ["110075", "110077"],
      kitchens,
    });
    const copy = buildTiffinHubCopy({
      localityName: "Dwarka",
      cityName: "New Delhi",
      tiffinKitchenCount: 1,
      lowestPerMealPaise: 11500,
      enrichment,
    });

    const { container } = render(
      <main>
        <SeoHubView
          mode="tiffin"
          locality={{
            id: "loc-1",
            slug: "dwarka",
            name: "Dwarka",
            city: "New Delhi",
            citySlug: "new-delhi",
            stateName: "Delhi",
          }}
          h1={copy.h1}
          heroLead={copy.heroLead}
          highlights={copy.highlights}
          faqs={copy.faqs}
          kitchens={kitchens}
          enrichment={enrichment}
          otherLocalities={[]}
        />
      </main>
    );

    expect(screen.getByRole("link", { name: "Daily Tiffins" })).toHaveAttribute("href", "/tiffins");
    expect(screen.getByRole("link", { name: "New Delhi" })).toHaveAttribute(
      "href",
      "/tiffins/new-delhi"
    );
    expect(screen.getAllByText(/Covers PIN 110075, 110077/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Dwarka Tiffin Schedule & Plan Options/i)).toBeVisible();
    expect(screen.getByText(/Ghar Ka Dabba/i)).toBeVisible();
    expect(await axe(container)).toHaveNoViolations();
  });
});
