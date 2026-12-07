// @vitest-environment jsdom
// tests/components/seo-hubs-ui.test.tsx
// Component & vitest-axe accessibility tests for SEO locality hubs, tiffin hubs, and internal link strips.

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { LocalitySeoLinksStrip } from "@/features/discovery/locality-seo-links-strip";
import { SeoHubView } from "@/features/discovery/seo-hub-view";
import { buildLocalityHubCopy, buildTiffinHubCopy } from "@/lib/seo/locality-seo-copy";

const SAMPLE_LOCALITY = {
  id: "loc-1",
  slug: "indiranagar",
  name: "Indiranagar",
  city: "Bengaluru",
  citySlug: "bengaluru",
  stateName: "Karnataka",
};

const OTHER_LOCALITIES = [
  {
    id: "loc-2",
    slug: "koramangala",
    name: "Koramangala",
    city: "Bengaluru",
    citySlug: "bengaluru",
    stateName: "Karnataka",
  },
];

const SAMPLE_KITCHEN = {
  id: "k-1",
  slug: "maa-ki-rasoi",
  displayName: "Maa Ki Rasoi",
  description: "Small-batch homestyle meals and weekly lunch tiffins.",
  localityId: "loc-1",
  localityName: "Indiranagar",
  isAcceptingOrders: true,
  fssaiNumber: "12345678901234",
  distanceKm: null,
  nextSlotLabel: "lunch",
  nextCutoffAt: "2026-12-03T03:30:00.000Z",
  openSlots: ["lunch"],
  coverImageUrl: "https://media.foodxo.in/kitchens/k1/cover.webp",
  isPureVeg: true,
  isVerifiedChef: true,
  dietaryTypes: ["veg"] as const,
  hasTiffinPlans: true,
  lowestPerMealPaise: 12000,
  weeklyMenuPreview: null,
  searchableDishes: ["Dal Tadka Thali"],
};

describe("Programmatic SEO Hub Views & Locality Links Strip", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders locality SEO hub with single h1, kitchen cards, FAQs, neighbour links, and 0 axe violations", async () => {
    const copy = buildLocalityHubCopy({
      localityName: SAMPLE_LOCALITY.name,
      cityName: SAMPLE_LOCALITY.city,
      kitchenCount: 1,
      pureVegCount: 1,
      tiffinKitchenCount: 1,
    });

    const { container } = render(
      <main>
        <SeoHubView
          mode="locality"
          locality={SAMPLE_LOCALITY}
          h1={copy.h1}
          heroLead={copy.heroLead}
          highlights={copy.highlights}
          faqs={copy.faqs}
          kitchens={[SAMPLE_KITCHEN]}
          otherLocalities={OTHER_LOCALITIES}
        />
      </main>
    );

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1, name: "Home-Cooked Food in Indiranagar, Bengaluru" })
    ).toBeVisible();
    expect(screen.getByRole("link", { name: /Order Food in Indiranagar/i })).toHaveAttribute(
      "href",
      "/kitchens?locality=indiranagar"
    );
    expect(screen.getByRole("link", { name: /Maa Ki Rasoi/i })).toHaveAttribute(
      "href",
      "/kitchens/maa-ki-rasoi"
    );
    expect(screen.getByRole("link", { name: /Koramangala Tiffins/i })).toHaveAttribute(
      "href",
      "/tiffins/bengaluru/koramangala"
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders tiffin SEO hub empty fallback + other kitchens cleanly with 0 axe violations", async () => {
    const copy = buildTiffinHubCopy({
      localityName: SAMPLE_LOCALITY.name,
      cityName: SAMPLE_LOCALITY.city,
      tiffinKitchenCount: 0,
      lowestPerMealPaise: null,
    });

    const { container } = render(
      <main>
        <SeoHubView
          mode="tiffin"
          locality={SAMPLE_LOCALITY}
          h1={copy.h1}
          heroLead={copy.heroLead}
          highlights={copy.highlights}
          faqs={copy.faqs}
          kitchens={[]}
          secondaryKitchens={[{ ...SAMPLE_KITCHEN, hasTiffinPlans: false }]}
          otherLocalities={OTHER_LOCALITIES}
        />
      </main>
    );

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Daily Tiffin Service in Indiranagar, Bengaluru",
      })
    ).toBeVisible();
    expect(screen.getByText(/No daily tiffin plans live in Indiranagar yet/i)).toBeVisible();
    expect(screen.getByText(/Indiranagar Tiffin Schedule & Plan Options/i)).toBeVisible();
    expect(screen.getByText(/More Verified Kitchens in Indiranagar/i)).toBeVisible();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders LocalitySeoLinksStrip with 44px touch target classes and clean city slugs", async () => {
    const { container } = render(
      <LocalitySeoLinksStrip
        localities={[{ id: "loc-3", slug: "saket", name: "Saket", city: "New Delhi" }]}
      />
    );

    const cityLink = screen.getByRole("link", { name: /New Delhi Hub/i });
    const foodLink = screen.getByRole("link", { name: /Home Food in Saket/i });
    const tiffinLink = screen.getByRole("link", { name: /Saket Tiffins/i });
    expect(cityLink).toHaveAttribute("href", "/localities/new-delhi");
    expect(foodLink).toHaveAttribute("href", "/localities/new-delhi/saket");
    expect(foodLink.className).toContain("min-h-[var(--control-hit-size)]");
    expect(tiffinLink).toHaveAttribute("href", "/tiffins/new-delhi/saket");
    expect(tiffinLink.className).toContain("min-h-[var(--control-hit-size)]");
    expect(await axe(container)).toHaveNoViolations();
  });
});
