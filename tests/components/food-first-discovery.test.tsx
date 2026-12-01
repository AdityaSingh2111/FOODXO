// @vitest-environment jsdom
// tests/components/food-first-discovery.test.tsx
// Component interaction and vitest-axe WCAG checks for Prompt 19-B food-first discovery UI.

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const pushMock = vi.hoisted(() => vi.fn());

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("@/lib/location/device-location", () => ({ clearDeviceLocation: vi.fn() }));

import { resolveKitchenPhotoUrl } from "@/config/meal-photos";
import { CravingChipsRail } from "@/features/discovery/craving-chips-rail";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { KitchenDirectoryFilters } from "@/features/discovery/kitchen-directory-filters";
import { LandingHero } from "@/features/discovery/landing-hero";

function installDomMocks(): void {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => true),
    })),
  });
}

const SAMPLE_WEEKLY_MENU = {
  mon: "Dal Tadka + Jeera Rice",
  tue: "Rajma Chawal + Raita",
  wed: "Chole + 3 Phulkas",
  thu: "Palak Paneer + Roti",
  fri: "Kadhi Pakora + Rice",
  sat: "Special Veg Thali",
};

describe("Prompt 19-B Food-First Discovery, Craving Chips & Tappable KitchenCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    installDomMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders CravingChipsRail with 8 photographic 64px craving tiles and zero axe violations", async () => {
    const { container } = render(
      <main>
        <h1>Home</h1>
        <CravingChipsRail />
      </main>
    );

    expect(screen.getByRole("heading", { level: 2, name: "What are you craving?" })).toBeVisible();
    const expectedChips = [
      ["Daily Tiffins", "/kitchens?tiffin=1"],
      ["Homestyle Thali", "/kitchens?q=Thali"],
      ["Lunch Specials", "/kitchens?slot=lunch"],
      ["Dinner Meals", "/kitchens?slot=dinner"],
      ["Parathas", "/kitchens?q=Paratha"],
      ["Dal & Roti", "/kitchens?q=Dal"],
      ["Breakfast", "/kitchens?slot=breakfast"],
      ["Pure Veg", "/kitchens?diet=pure_veg"],
    ] as const;

    for (const [label, href] of expectedChips) {
      const link = screen.getByRole("link", { name: label });
      expect(link).toHaveAttribute("href", href);
      expect(link).toHaveClass("min-h-[var(--control-hit-size)]");
      expect(link.querySelector(".rounded-full.h-16.w-16")).not.toBeNull();
    }
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders streamlined 3-line KitchenCard without heavy badges or modal buttons and passes axe", async () => {
    const { container } = render(
      <main>
        <h1>Home Kitchens</h1>
        <h2>Open &amp; Cooking Nearby</h2>
        <KitchenCard
          kitchen={{
            id: "k-1",
            slug: "tiffin-ghar-demo",
            displayName: "Tiffin Ghar Kitchen",
            description: "Slow-cooked homestyle meals prepared fresh every morning.",
            isAcceptingOrders: true,
            fssaiNumber: "13326011000421",
            localityName: "Central Sector Demo",
            distanceKm: 1.2,
            isPureVeg: true,
            hasTiffinPlans: true,
            lowestPerMealPaise: 11500,
            weeklyMenuPreview: {
              planName: "Classic Lunch Tiffin",
              mealSlot: "lunch",
              menu: SAMPLE_WEEKLY_MENU,
            },
          }}
        />
      </main>
    );

    expect(screen.getByRole("link", { name: "Tiffin Ghar Kitchen" })).toHaveAttribute(
      "href",
      "/kitchens/tiffin-ghar-demo"
    );
    expect(screen.getByTestId("kitchen-status-indicator")).toHaveTextContent("Open");
    expect(screen.getByRole("img", { name: "FSSAI verified" })).toBeInTheDocument();
    expect(screen.queryByText("FSSAI Verified")).toBeNull();
    expect(screen.queryByText("13326011000421")).toBeNull();
    expect(screen.queryByRole("button", { name: "Weekly Menu" })).toBeNull();
    expect(screen.getByTestId("kitchen-tiffin-pill")).toHaveTextContent("Tiffins from ₹115/meal");
    expect(screen.getByTestId("kitchen-meta-line")).toHaveTextContent(
      "Central Sector Demo · 1.2 km"
    );
    expect(screen.getByText("Weekly Tiffins available →")).toBeInTheDocument();
    const fallbackImg = screen.getByRole("img", { name: "Tiffin Ghar Kitchen homestyle kitchen" });
    expect(fallbackImg.getAttribute("src")).toMatch(/\/images\/meals\/.+\.jpg$/);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("prefers custom coverPhotoUrl in resolveKitchenPhotoUrl & KitchenCard and falls back cleanly to /images/meals/*.jpg", async () => {
    const customUrl = "https://cdn.example.test/kitchens/custom-cover.jpg";
    expect(resolveKitchenPhotoUrl(customUrl, "tiffin-ghar-demo")).toBe(customUrl);
    expect(resolveKitchenPhotoUrl("   ", "tiffin-ghar-demo")).toMatch(/^\/images\/meals\/.+\.jpg$/);
    expect(resolveKitchenPhotoUrl(null, "tiffin-ghar-demo")).toBe(
      resolveKitchenPhotoUrl(undefined, "tiffin-ghar-demo")
    );

    const { container } = render(
      <main>
        <h1>Home Kitchens</h1>
        <h2>Featured</h2>
        <KitchenCard
          kitchen={{
            id: "k-custom",
            slug: "spice-hearth-demo",
            displayName: "Spice Hearth Kitchen",
            description: "Regional thalis prepared fresh.",
            isAcceptingOrders: true,
            fssaiNumber: "13326011000892",
            coverPhotoUrl: customUrl,
          }}
        />
      </main>
    );

    const photoFrame = screen.getByTestId("kitchen-card-photo");
    const img = screen.getByRole("img", { name: "Spice Hearth Kitchen homestyle kitchen" });
    expect(photoFrame).toContainElement(img);
    expect(img).toHaveAttribute("src", customUrl);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders borderless KitchenDirectoryFilters with Clear, Open now, Daily Tiffins, and kitchen count", async () => {
    const onNav = vi.fn();
    const { container } = render(
      <main>
        <h1>Home Kitchens</h1>
        <KitchenDirectoryFilters
          activeLocalitySlug={null}
          searchQuery=""
          acceptingOnly
          dietFilter={null}
          slotFilter={null}
          tiffinOnly={false}
          sortBy={null}
          matchedCount={2}
          onFiltersNavigate={onNav}
        />
      </main>
    );

    expect(screen.getByText("2 kitchens")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pure Veg" })).toBeNull();
    expect(screen.getByRole("button", { name: "Open now" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: "Daily Tiffins" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Lowest Price" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Clear/i })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders visual food LandingHero with Browse Kitchens CTA only and zero axe violations", async () => {
    const { container } = render(
      <main>
        <LandingHero activeKitchenCount={3} />
      </main>
    );

    expect(screen.getByRole("link", { name: "Browse Kitchens" })).toHaveAttribute(
      "href",
      "/kitchens"
    );
    expect(screen.queryByRole("link", { name: "Partner as a Home Chef" })).toBeNull();
    expect(screen.queryByText("Today's Meal Slots")).toBeNull();
    expect(
      screen
        .getByRole("img", {
          name: "Overhead spread of warm Indian home-cooked dishes, dal, paneer, and phulkas",
        })
        .getAttribute("src")
    ).toMatch(/\/images\/meals\/kitchen-hero-platter\.jpg$/);
    expect(await axe(container)).toHaveNoViolations();
  });
});
