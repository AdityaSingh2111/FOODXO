// @vitest-environment jsdom
// tests/components/kitchen-filters-sheet.test.tsx
// Tests two-button /kitchens control strip, KitchenFiltersSheet draft/apply sync, and VegMode bi-directional sync.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pushMock, clearDeviceLocationMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  clearDeviceLocationMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    refresh: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock("@/lib/location/device-location", () => ({
  clearDeviceLocation: clearDeviceLocationMock,
}));

import { brandConfig } from "@/config/brand";
import { KitchenDirectoryFilters } from "@/features/discovery/kitchen-directory-filters";
import { VEG_MODE_COOKIE_NAME, getVegModeSnapshot, setVegMode } from "@/lib/preferences/veg-mode";

const LOCALITIES = [
  { id: "loc-1", slug: "central-sector-demo", name: "Central Sector Demo" },
  { id: "loc-2", slug: "green-park-demo", name: "Green Park Demo" },
] as const;

function installMatchMedia(mobile: boolean): void {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: mobile,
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

describe("Prompt 28-A Two-Button Directory Strip & KitchenFiltersSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    document.cookie = `${VEG_MODE_COOKIE_NAME}=; path=/; max-age=0`;
    installMatchMedia(false);
  });

  afterEach(cleanup);

  it("renders exactly two filter buttons, excludes Verified from Filters badge, and toggles ?verified=1", async () => {
    const onNav = vi.fn();
    const { container, rerender } = render(
      <main>
        <h1>Home Kitchens</h1>
        <KitchenDirectoryFilters
          localities={LOCALITIES}
          activeLocalitySlug={null}
          searchQuery=""
          acceptingOnly={false}
          verifiedOnly={false}
          matchedCount={5}
          onFiltersNavigate={onNav}
        />
      </main>
    );

    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.textContent?.trim())).toEqual([
      "Filters",
      `${brandConfig.name} Verified`,
    ]);
    expect(screen.queryByRole("button", { name: /^Clear/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Open now" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Daily Tiffins" })).toBeNull();
    expect(screen.getByText("5 kitchens")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: `${brandConfig.name} Verified` }));
    expect(onNav).toHaveBeenCalledWith("/kitchens?verified=1");

    rerender(
      <main>
        <h1>Home Kitchens</h1>
        <KitchenDirectoryFilters
          localities={LOCALITIES}
          activeLocalitySlug={null}
          searchQuery=""
          acceptingOnly={false}
          verifiedOnly
          matchedCount={2}
          onFiltersNavigate={onNav}
        />
      </main>
    );

    expect(screen.getByRole("button", { name: `${brandConfig.name} Verified` })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: "Filters" })).toHaveTextContent("Filters");
    expect(screen.getByRole("button", { name: /^Clear/i })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("keeps sheet edits in local draft until Apply Filters, preserves ?q=, and syncs Verified & VegMode", async () => {
    const onNav = vi.fn();
    const { baseElement } = render(
      <main>
        <h1>Home Kitchens</h1>
        <KitchenDirectoryFilters
          localities={LOCALITIES}
          activeLocalitySlug={null}
          searchQuery="thali"
          acceptingOnly={false}
          verifiedOnly
          activeLat={28.6139}
          activeLng={77.209}
          matchedCount={3}
          onFiltersNavigate={onNav}
        />
      </main>
    );

    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    const sheet = await screen.findByTestId("kitchen-filters-sheet", {}, { timeout: 5000 });
    expect(sheet).toBeVisible();
    expect(screen.getByRole("radio", { name: "Nearest" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: `${brandConfig.name} Verified Chef` })
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "All" })).toBeNull();

    // Edits stay local until Apply Filters commits them in one navigation.
    fireEvent.click(screen.getByRole("radio", { name: "Open Now First" }));
    fireEvent.click(screen.getByRole("button", { name: "Open now" }));
    fireEvent.click(screen.getByRole("button", { name: "Lunch" }));
    fireEvent.click(screen.getByRole("button", { name: "Pure Veg only" }));
    fireEvent.click(screen.getByRole("button", { name: "Central Sector Demo" }));
    expect(onNav).not.toHaveBeenCalled();

    expect(screen.getByRole("button", { name: "Clear all" })).toHaveClass("min-h-[48px]");
    const applyBtn = screen.getByRole("button", { name: "Apply Filters" });
    expect(applyBtn).toHaveClass("min-h-[48px]");
    expect(await axe(baseElement)).toHaveNoViolations();

    fireEvent.click(applyBtn);
    expect(onNav).toHaveBeenCalledTimes(1);
    const appliedUrl = onNav.mock.calls[0]?.[0] as string;
    expect(appliedUrl).toContain("locality=central-sector-demo");
    expect(appliedUrl).toContain("q=thali");
    expect(appliedUrl).toContain("accepting=1");
    expect(appliedUrl).toContain("verified=1");
    expect(appliedUrl).toContain("veg=1");
    expect(appliedUrl).toContain("slot=lunch");
    expect(appliedUrl).toContain("sort=open_first");
    expect(getVegModeSnapshot()).toBe(true);
  });

  it("renders mobile BottomSheet branch cleanly and clears VegMode on Clear all", async () => {
    installMatchMedia(true);
    setVegMode(true);
    const onNav = vi.fn();

    const { baseElement } = render(
      <main>
        <h1>Home Kitchens</h1>
        <KitchenDirectoryFilters
          localities={LOCALITIES}
          activeLocalitySlug={null}
          searchQuery=""
          acceptingOnly
          vegOnly
          initialVegMode
          matchedCount={1}
          onFiltersNavigate={onNav}
        />
      </main>
    );

    fireEvent.click(screen.getByRole("button", { name: /^Filters, 2 active$/ }));
    await screen.findByTestId("kitchen-filters-sheet");
    expect(screen.getByRole("button", { name: "Pure Veg only" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(await axe(baseElement)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(onNav).toHaveBeenCalledWith("/kitchens");
    expect(getVegModeSnapshot()).toBe(false);
  });
});
