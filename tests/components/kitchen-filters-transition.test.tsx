// @vitest-environment jsdom
// tests/components/kitchen-filters-transition.test.tsx
// Tests optimistic useTransition filter updates, Clear locking, MobileFilterSheet transitions, and WCAG compliance.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pushMock, clearDeviceLocationMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  clearDeviceLocationMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("@/lib/location/device-location", () => ({
  clearDeviceLocation: clearDeviceLocationMock,
}));

import { KitchenDirectoryFilters } from "@/features/discovery/kitchen-directory-filters";
import { MobileFilterSheet } from "@/features/discovery/mobile-filter-sheet";

const getBtn = (name: string | RegExp) => screen.getByRole("button", { name });

function createDeferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

async function settle(...items: Array<{ promise: Promise<void>; resolve: () => void }>) {
  await act(async () => {
    items.forEach((item) => item.resolve());
    await Promise.all(items.map((item) => item.promise));
  });
}

const IDLE_FILTERS = {
  activeLocalitySlug: null,
  searchQuery: "",
  acceptingOnly: false,
  dietFilter: null,
  slotFilter: null,
  tiffinOnly: false,
  sortBy: null,
  matchedCount: 4,
};

const renderFilters = (
  overrides: Partial<React.ComponentProps<typeof KitchenDirectoryFilters>> = {}
) => (
  <main>
    <h1>Home Kitchens</h1>
    <KitchenDirectoryFilters {...IDLE_FILTERS} {...overrides} />
  </main>
);

const renderSheet = (overrides: Partial<React.ComponentProps<typeof MobileFilterSheet>> = {}) => (
  <main>
    <h1>Filters</h1>
    <MobileFilterSheet
      dietFilter={null}
      slotFilter={null}
      tiffinOnly={false}
      sortBy={null}
      onApply={vi.fn()}
      {...overrides}
    />
  </main>
);

describe("Prompt 22-D Optimistic useTransition Filter & Clear States", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
  });

  afterEach(() => cleanup());

  it("hides Clear when idle/empty, flips pill aria-pressed at 0ms, sets aria-busy, and preserves multi-clicks", async () => {
    const nav1 = createDeferred();
    const nav2 = createDeferred();
    pushMock.mockImplementationOnce(() => nav1.promise).mockImplementationOnce(() => nav2.promise);

    const { container, rerender } = render(renderFilters());
    const toolbar = screen.getByTestId("kitchen-directory-filters");
    expect(screen.queryByRole("button", { name: /^Clear/i })).not.toBeInTheDocument();
    expect(toolbar).not.toHaveAttribute("aria-busy");

    const pureVegBtn = getBtn("Pure Veg");
    const tiffinBtn = getBtn("Daily Tiffins");

    fireEvent.click(pureVegBtn);
    expect(pushMock).toHaveBeenCalledWith("/kitchens?diet=pure_veg", { scroll: false });
    expect(toolbar).toHaveAttribute("aria-busy", "true");
    expect(pureVegBtn).toHaveAttribute("aria-pressed", "true");
    expect(pureVegBtn).toHaveAttribute("aria-busy", "true");
    expect(pureVegBtn.querySelector("svg.animate-spin")).not.toBeNull();
    expect(tiffinBtn).toHaveAttribute("aria-pressed", "false");
    expect(getBtn(/^Clear/i)).toBeDisabled();

    // Multi-click while pending stacks onto optimistic state instead of dropping Pure Veg.
    fireEvent.click(tiffinBtn);
    expect(pushMock).toHaveBeenCalledWith("/kitchens?diet=pure_veg&tiffin=1", { scroll: false });
    expect(pureVegBtn).toHaveAttribute("aria-pressed", "true");
    expect(tiffinBtn).toHaveAttribute("aria-pressed", "true");
    expect(tiffinBtn.querySelector("svg.animate-spin")).not.toBeNull();
    expect(await axe(container)).toHaveNoViolations();

    await settle(nav1, nav2);
    rerender(renderFilters({ dietFilter: "pure_veg", tiffinOnly: true }));
    expect(toolbar).not.toHaveAttribute("aria-busy");
    expect(tiffinBtn.querySelector("svg.animate-spin")).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows Clearing..., resets optimistic pills at 0ms, blocks duplicate Clear clicks, and strips query params", async () => {
    const deferred = createDeferred();
    pushMock.mockImplementationOnce(() => deferred.promise);

    const { container, rerender } = render(
      renderFilters({
        activeLocalitySlug: "lajpat-nagar",
        searchQuery: "thali",
        acceptingOnly: true,
        dietFilter: "pure_veg",
        slotFilter: "lunch",
        tiffinOnly: true,
        sortBy: "price_asc",
        matchedCount: 1,
      })
    );
    const toolbar = screen.getByTestId("kitchen-directory-filters");
    const clearBtn = getBtn(/^Clear/i);
    expect(getBtn("Pure Veg")).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(clearBtn);
    expect(clearDeviceLocationMock).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledWith("/kitchens", { scroll: false });
    expect(toolbar).toHaveAttribute("aria-busy", "true");
    expect(getBtn("Pure Veg")).toHaveAttribute("aria-pressed", "false");
    expect(getBtn("Open now")).toHaveAttribute("aria-pressed", "false");
    expect(clearBtn).toBeDisabled();
    expect(clearBtn).toHaveAttribute("aria-busy", "true");
    expect(clearBtn).toHaveTextContent("Clearing...");
    expect(clearBtn.querySelector("svg.animate-spin")).not.toBeNull();

    fireEvent.click(clearBtn);
    expect(pushMock).toHaveBeenCalledTimes(1);
    expect(await axe(container)).toHaveNoViolations();

    await settle(deferred);
    rerender(renderFilters({ matchedCount: 6 }));
    expect(screen.queryByRole("button", { name: /^Clear/i })).not.toBeInTheDocument();
    expect(toolbar).not.toHaveAttribute("aria-busy");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("toggles MobileFilterSheet chips instantly, locks Apply with Applying..., and closes cleanly", async () => {
    const deferred = createDeferred();
    const onApply = vi.fn(() => deferred.promise);
    const { baseElement } = render(renderSheet({ onApply }));

    const trigger = getBtn("Filters");
    fireEvent.click(trigger);
    const sheet = await screen.findByTestId("mobile-filter-sheet");

    const vegChip = getBtn("Pure Veg");
    const lunchChip = getBtn("lunch");
    expect(vegChip).toHaveClass("active:scale-95", "motion-reduce:active:scale-100");
    fireEvent.click(vegChip);
    fireEvent.click(lunchChip);
    expect(vegChip).toHaveAttribute("aria-pressed", "true");
    expect(lunchChip).toHaveAttribute("aria-pressed", "true");

    const applyBtn = getBtn("Show Kitchens");
    fireEvent.click(applyBtn);
    expect(onApply).toHaveBeenCalledWith({
      diet: "pure_veg",
      slot: "lunch",
      tiffin: false,
      sort: null,
    });
    expect(sheet).toHaveAttribute("aria-busy", "true");
    expect(applyBtn).toBeDisabled();
    expect(applyBtn).toHaveTextContent("Applying...");
    expect(getBtn("Clear All")).toBeDisabled();
    fireEvent.click(applyBtn);
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(await axe(baseElement)).toHaveNoViolations();

    await settle(deferred);
    await waitFor(() => expect(trigger).toHaveAttribute("data-state", "closed"));
  });

  it("clears MobileFilterSheet chips at 0ms and locks Clear All with Clearing... during transition", async () => {
    const deferred = createDeferred();
    const onApply = vi.fn(() => deferred.promise);
    const { baseElement } = render(
      renderSheet({
        dietFilter: "pure_veg",
        slotFilter: "dinner",
        tiffinOnly: true,
        sortBy: "price_asc",
        onApply,
      })
    );

    const trigger = getBtn("Filters, 4 active");
    fireEvent.click(trigger);
    const sheet = await screen.findByTestId("mobile-filter-sheet");
    expect(getBtn("Pure Veg")).toHaveAttribute("aria-pressed", "true");

    const clearAllBtn = getBtn("Clear All");
    fireEvent.click(clearAllBtn);
    expect(onApply).toHaveBeenCalledWith({ diet: null, slot: null, tiffin: false, sort: null });
    expect(getBtn("Pure Veg")).toHaveAttribute("aria-pressed", "false");
    expect(getBtn("dinner")).toHaveAttribute("aria-pressed", "false");
    expect(clearAllBtn).toBeDisabled();
    expect(clearAllBtn).toHaveTextContent("Clearing...");
    expect(getBtn("Show Kitchens")).toBeDisabled();
    expect(sheet).toHaveAttribute("aria-busy", "true");
    expect(await axe(baseElement)).toHaveNoViolations();

    await settle(deferred);
    await waitFor(() => expect(trigger).toHaveAttribute("data-state", "closed"));
  });
});
