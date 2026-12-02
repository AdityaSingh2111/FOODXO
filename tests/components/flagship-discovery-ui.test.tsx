// @vitest-environment jsdom
// tests/components/flagship-discovery-ui.test.tsx
// Component interaction & vitest-axe WCAG tests for Prompt 15-E flagship consumer discovery UI.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pushMock, pathnameRef } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  pathnameRef: { current: "/kitchens" },
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => pathnameRef.current,
  useRouter: () => ({ push: pushMock, refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("@/lib/location/device-location", () => ({
  clearDeviceLocation: vi.fn(),
}));

import { brandConfig } from "@/config/brand";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { KitchenDirectoryFilters } from "@/features/discovery/kitchen-directory-filters";
import { KitchenFiltersSheet } from "@/features/discovery/kitchen-filters-sheet";
import { HeaderSearchBar } from "@/features/navigation/header-search-bar";
import { WeeklyThaliPreviewSheet } from "@/features/subscriptions/weekly-thali-preview-sheet";

function installDomMocks() {
  const noop = vi.fn();
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: noop,
      removeListener: noop,
      addEventListener: noop,
      removeEventListener: noop,
      dispatchEvent: vi.fn(() => true),
    })),
  });
}

const SAMPLE_MENU = {
  mon: "Dal Tadka + Rice + 2 Phulkas",
  tue: "Rajma Chawal + Boondi Raita",
  wed: "Chole Masala + Jeera Rice",
  thu: "Palak Paneer + 2 Phulkas",
  fri: "Kadhi Pakora + Steamed Rice",
  sat: "Special Weekend Veg Thali",
};

const BASE_KITCHEN = {
  id: "k-1",
  slug: "tiffin-ghar-demo",
  displayName: "Tiffin Ghar Kitchen",
  description: "Homestyle small-batch meals prepared fresh daily.",
  isAcceptingOrders: true,
  fssaiNumber: "13326011000421",
  localityName: "Central Sector Demo",
};

describe("Prompt 15-E Flagship Consumer Discovery UI & Accessibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    installDomMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it("renders 3-line KitchenCard with photo error fallback, Pure Veg pill, tiffin scrim & Popular dish footer", async () => {
    const { container } = render(
      <main>
        <h1>Home Kitchens</h1>
        <h2>Featured</h2>
        <KitchenCard
          kitchen={{
            ...BASE_KITCHEN,
            coverImageUrl: "https://cdn.example.test/kitchens/k1/cover.webp",
            isPureVeg: true,
            dietaryTypes: ["veg"],
            hasTiffinPlans: true,
            lowestPerMealPaise: 11500,
            weeklyMenuPreview: {
              planName: "Classic Lunch Tiffin",
              mealSlot: "lunch",
              menu: SAMPLE_MENU,
            },
          }}
          matchedDishLabel="Dal Tadka Thali"
        />
      </main>
    );

    const coverImg = screen.getByRole("img", { name: "Tiffin Ghar Kitchen homestyle kitchen" });
    expect(coverImg).toHaveAttribute("src", "https://cdn.example.test/kitchens/k1/cover.webp");
    expect(screen.getByText("Pure Veg")).toBeInTheDocument();
    expect(screen.getByTestId("kitchen-tiffin-pill")).toHaveTextContent("Tiffins from ₹115/meal");
    expect(screen.getByText("Popular: Dal Tadka Thali")).toBeInTheDocument();
    expect(screen.getByTestId("kitchen-status-indicator")).toHaveTextContent("Open");
    expect(await axe(container)).toHaveNoViolations();

    // Photo load error falls back gracefully to local CulinaryArtwork SVG
    fireEvent.error(coverImg);
    expect(
      screen.queryByRole("img", { name: "Tiffin Ghar Kitchen homestyle kitchen" })
    ).not.toBeInTheDocument();
    expect(container.querySelector("svg circle")).not.toBeNull();
  });

  it("debounces HeaderSearchBar input by 200ms on /kitchens and handles Clear search cleanly", async () => {
    const onNavigate = vi.fn();
    window.history.replaceState(null, "", "/kitchens?accepting=1");
    const { container } = render(<HeaderSearchBar initialQuery="" onNavigate={onNavigate} />);

    vi.useFakeTimers();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search dishes or kitchens" }), {
      target: { value: "rajma" },
    });
    expect(onNavigate).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(210);
    });
    expect(onNavigate).toHaveBeenCalledWith("/kitchens?accepting=1&q=rajma");

    vi.useRealTimers();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(onNavigate).toHaveBeenCalledWith("/kitchens?accepting=1");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders two-button directory bar (Filters + Verified) without inline quick pills or locality nav", async () => {
    const onNav = vi.fn();
    const { container } = render(
      <main>
        <h1>Home Kitchens</h1>
        <KitchenDirectoryFilters
          activeLocalitySlug={null}
          searchQuery=""
          acceptingOnly={false}
          verifiedOnly={false}
          slotFilter={null}
          tiffinOnly={false}
          sortBy={null}
          matchedCount={2}
          onFiltersNavigate={onNav}
        />
      </main>
    );

    expect(
      screen.queryByRole("navigation", { name: "Filter kitchens by locality" })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Daily Tiffins" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Lunch" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: `${brandConfig.name} Verified` }));
    expect(onNav).toHaveBeenCalledWith("/kitchens?verified=1");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("opens KitchenFiltersSheet, toggles filters, applies selection, and passes axe", async () => {
    const onApply = vi.fn();
    const { baseElement } = render(
      <main>
        <h1>Filters test</h1>
        <KitchenFiltersSheet
          open
          onOpenChange={vi.fn()}
          currentFilters={{
            sort: null,
            accepting: false,
            verified: false,
            tiffin: false,
            slot: null,
            veg: false,
            locality: null,
          }}
          localities={[{ id: "l1", slug: "central-sector-demo", name: "Central Sector Demo" }]}
          hasCoordinates={false}
          onApply={onApply}
        />
      </main>
    );

    const sheet = await screen.findByTestId("kitchen-filters-sheet");
    expect(sheet).toBeVisible();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Daily Tiffins available" })).toBeVisible()
    );
    fireEvent.click(screen.getByRole("button", { name: "Daily Tiffins available" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply Filters" }));
    expect(onApply).toHaveBeenCalledWith({
      sort: null,
      accepting: false,
      verified: false,
      tiffin: true,
      slot: null,
      veg: false,
      locality: null,
    });
    expect(await axe(baseElement)).toHaveNoViolations();
  });

  it("renders WeeklyThaliPreviewSheet Mon-Sat dishes with deep-link CTA and zero axe violations", async () => {
    const { baseElement } = render(
      <WeeklyThaliPreviewSheet
        kitchenName="Tiffin Ghar Kitchen"
        kitchenSlug="tiffin-ghar-demo"
        preview={{ planName: "Weekly 6-Meal Lunch Tiffin", mealSlot: "lunch", menu: SAMPLE_MENU }}
        lowestPerMealPaise={12000}
        open
        onOpenChange={vi.fn()}
      />
    );

    expect(screen.getByText("Rajma Chawal + Boondi Raita")).toBeVisible();
    expect(screen.getByText("₹120/meal")).toBeVisible();
    expect(screen.getByRole("link", { name: /view plans & subscribe/i })).toHaveAttribute(
      "href",
      "/kitchens/tiffin-ghar-demo?tab=plans"
    );
    expect(await axe(baseElement)).toHaveNoViolations();
  });
});
