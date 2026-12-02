// @vitest-environment jsdom
// tests/components/kitchen-filters-transition.test.tsx
// Tests optimistic useTransition filter updates, Clear locking, KitchenFiltersSheet transitions, and WCAG compliance.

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
vi.mock("@/lib/location/device-location", () => ({ clearDeviceLocation: clearDeviceLocationMock }));

import { brandConfig } from "@/config/brand";
import { KitchenDirectoryFilters } from "@/features/discovery/kitchen-directory-filters";
import { KitchenFiltersSheet } from "@/features/discovery/kitchen-filters-sheet";

import { installCartTestDomMocks } from "./helpers/storefront-cart-fixtures";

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

const LOCALITIES = [{ id: "l1", slug: "lajpat-nagar", name: "Lajpat Nagar" }] as const;
const EMPTY_DRAFT = {
  sort: null,
  accepting: false,
  verified: false,
  tiffin: false,
  slot: null,
  veg: false,
  locality: null,
};

const renderFilters = (
  overrides: Partial<React.ComponentProps<typeof KitchenDirectoryFilters>> = {}
) => (
  <main>
    <h1>Home Kitchens</h1>
    <KitchenDirectoryFilters
      localities={LOCALITIES}
      activeLocalitySlug={null}
      searchQuery=""
      acceptingOnly={false}
      matchedCount={4}
      {...overrides}
    />
  </main>
);

const renderSheet = (overrides: Partial<React.ComponentProps<typeof KitchenFiltersSheet>> = {}) => (
  <main>
    <h1>Filters</h1>
    <KitchenFiltersSheet
      open
      onOpenChange={vi.fn()}
      currentFilters={EMPTY_DRAFT}
      localities={LOCALITIES}
      hasCoordinates={false}
      onApply={vi.fn()}
      {...overrides}
    />
  </main>
);

describe("Prompt 22-D / 28-A Optimistic useTransition Filter & Clear States", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    installCartTestDomMocks(false);
  });

  afterEach(() => cleanup());

  it("hides Clear when idle, flips Verified aria-pressed at 0ms, and prevents rapid tap races", async () => {
    const nav1 = createDeferred();
    const nav2 = createDeferred();
    pushMock.mockImplementationOnce(() => nav1.promise).mockImplementationOnce(() => nav2.promise);

    const { container, rerender } = render(renderFilters());
    const toolbar = screen.getByTestId("kitchen-directory-filters");
    expect(screen.queryByRole("button", { name: /^Clear/i })).not.toBeInTheDocument();

    const verifiedBtn = getBtn(`${brandConfig.name} Verified`);
    fireEvent.click(verifiedBtn);
    expect(pushMock).toHaveBeenCalledWith("/kitchens?verified=1", { scroll: false });
    expect(toolbar).toHaveAttribute("aria-busy", "true");
    expect(verifiedBtn).toHaveAttribute("aria-pressed", "true");
    expect(verifiedBtn.querySelector("svg.animate-spin")).not.toBeNull();
    expect(getBtn(/^Clear/i)).toBeDisabled();

    fireEvent.click(verifiedBtn);
    expect(pushMock).toHaveBeenCalledWith("/kitchens", { scroll: false });
    expect(verifiedBtn).toHaveAttribute("aria-pressed", "false");
    expect(await axe(container)).toHaveNoViolations();

    await settle(nav1, nav2);
    rerender(renderFilters({ verifiedOnly: false }));
    expect(toolbar).not.toHaveAttribute("aria-busy");
    expect(verifiedBtn.querySelector("svg.animate-spin")).toBeNull();
  });

  it("shows Clearing..., resets optimistic filters at 0ms, and blocks duplicate Clear clicks", async () => {
    const deferred = createDeferred();
    pushMock.mockImplementationOnce(() => deferred.promise);

    const { container, rerender } = render(
      renderFilters({
        activeLocalitySlug: "lajpat-nagar",
        searchQuery: "thali",
        acceptingOnly: true,
        verifiedOnly: true,
        vegOnly: true,
        slotFilter: "lunch",
        tiffinOnly: true,
        sortBy: "open_first",
        matchedCount: 1,
      })
    );
    const toolbar = screen.getByTestId("kitchen-directory-filters");
    const clearBtn = getBtn(/^Clear/i);
    const verifiedBtn = getBtn(`${brandConfig.name} Verified`);
    expect(verifiedBtn).toHaveAttribute("aria-pressed", "true");
    expect(getBtn(/^Filters, 6 active$/)).toBeInTheDocument();

    fireEvent.click(clearBtn);
    expect(clearDeviceLocationMock).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledWith("/kitchens", { scroll: false });
    expect(toolbar).toHaveAttribute("aria-busy", "true");
    expect(verifiedBtn).toHaveAttribute("aria-pressed", "false");
    expect(clearBtn).toBeDisabled();
    expect(clearBtn).toHaveTextContent("Clearing...");

    fireEvent.click(clearBtn);
    expect(pushMock).toHaveBeenCalledTimes(1);
    expect(await axe(container)).toHaveNoViolations();

    await settle(deferred);
    rerender(renderFilters({ matchedCount: 6 }));
    expect(screen.queryByRole("button", { name: /^Clear/i })).not.toBeInTheDocument();
  });

  it("toggles KitchenFiltersSheet chips instantly, locks Apply Filters, and closes cleanly", async () => {
    const deferred = createDeferred();
    const onApply = vi.fn(() => deferred.promise);
    const onOpenChange = vi.fn();
    const { baseElement } = render(renderSheet({ onApply, onOpenChange }));

    const sheet = await screen.findByTestId("kitchen-filters-sheet");
    const vegChip = getBtn("Pure Veg only");
    fireEvent.click(vegChip);
    fireEvent.click(getBtn("Lunch"));
    expect(vegChip).toHaveAttribute("aria-pressed", "true");

    const applyBtn = getBtn("Apply Filters");
    fireEvent.click(applyBtn);
    expect(onApply).toHaveBeenCalledWith({ ...EMPTY_DRAFT, slot: "lunch", veg: true });
    expect(sheet).toHaveAttribute("aria-busy", "true");
    expect(applyBtn).toBeDisabled();
    expect(applyBtn).toHaveTextContent("Applying...");
    expect(getBtn("Clear all")).toBeDisabled();
    expect(await axe(baseElement)).toHaveNoViolations();

    await settle(deferred);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("clears KitchenFiltersSheet chips at 0ms and locks Clear all during transition", async () => {
    const deferred = createDeferred();
    const onApply = vi.fn(() => deferred.promise);
    const onOpenChange = vi.fn();
    const { baseElement } = render(
      renderSheet({
        currentFilters: {
          sort: "open_first",
          accepting: true,
          verified: true,
          tiffin: true,
          slot: "dinner",
          veg: true,
          locality: "lajpat-nagar",
        },
        onApply,
        onOpenChange,
      })
    );

    const sheet = await screen.findByTestId("kitchen-filters-sheet");
    const clearAllBtn = getBtn("Clear all");
    fireEvent.click(clearAllBtn);
    expect(onApply).toHaveBeenCalledWith(EMPTY_DRAFT);
    expect(getBtn("Pure Veg only")).toHaveAttribute("aria-pressed", "false");
    expect(getBtn("Dinner")).toHaveAttribute("aria-pressed", "false");
    expect(clearAllBtn).toBeDisabled();
    expect(clearAllBtn).toHaveTextContent("Clearing...");
    expect(getBtn("Apply Filters")).toBeDisabled();
    expect(sheet).toHaveAttribute("aria-busy", "true");
    expect(await axe(baseElement)).toHaveNoViolations();

    await settle(deferred);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });
});
