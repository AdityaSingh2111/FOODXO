// @vitest-environment jsdom
// tests/components/storefront-menu-rows.test.tsx
// Component interaction and vitest-axe WCAG tests for Prompt 19-C storefront dish rows, sticky subheader, and terracotta bar.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { resolveDishPhotoUrl } from "@/config/meal-photos";
import { routes } from "@/config/routes";
import { KitchenStickySubheader } from "@/features/discovery/kitchen-sticky-subheader";
import { ScheduleDishCard } from "@/features/discovery/schedule-dish-card";
import { ScheduleStickyBar } from "@/features/discovery/schedule-sticky-bar";

import { VEG_ID, installCartTestDomMocks } from "./helpers/storefront-cart-fixtures";

import type { ScheduleMenuItemView } from "@/features/discovery/schedule-dish-card";
import type { ScheduleStickyBarProps } from "@/features/discovery/schedule-sticky-bar";

const SAMPLE_DISH: ScheduleMenuItemView = {
  menuScheduleItemId: VEG_ID,
  name: "Rajma Chawal Bowl",
  description: "Slow-simmered Kashmiri rajma over fragrant basmati rice.",
  portionDescription: "450g",
  dietaryType: "veg",
  allergenTags: ["Dairy"],
  unitPricePaise: 22950,
  packagingFeePaise: 1500,
  remainingPortions: 3,
  maxPerOrder: 4,
  imageUrl: null,
};

function makeStickyBarProps(
  overrides: Partial<ScheduleStickyBarProps> = {}
): ScheduleStickyBarProps {
  return {
    kitchenName: "Maa Ka Kitchen",
    activeScheduleLabel: "Lunch · Mon, 30 Nov",
    entries: [{ item: SAMPLE_DISH, quantity: 1 }],
    selectedCount: 1,
    subtotalPaise: 22950,
    minOrderPaise: 15000,
    freeDeliveryThresholdPaise: 39900,
    slotDisabled: false,
    canProceed: true,
    checkoutHref: "/checkout?kitchen=maa-ka-kitchen",
    onAdjustQuantity: vi.fn(),
    ...overrides,
  };
}

function resolveRenderedImageSource(img: Element): string {
  const raw = img.getAttribute("src") ?? "";
  const parsed = new URL(raw, "http://localhost");
  if (parsed.pathname === "/_next/image") {
    return parsed.searchParams.get("url") ?? raw;
  }
  return raw;
}

describe("Prompt 19-C Storefront Menu Rows & Sticky Controls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    installCartTestDomMocks(true);
    Object.defineProperty(window, "scrollY", { configurable: true, writable: true, value: 0 });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    cleanup();
  });

  it("renders horizontal ScheduleDishCard with ADD pill -> terracotta stepper and zero axe violations", async () => {
    const onAdjust = vi.fn();
    const firstRender = render(
      <ScheduleDishCard
        item={SAMPLE_DISH}
        quantity={0}
        slotDisabled={false}
        onAdjustQuantity={onAdjust}
      />
    );

    expect(screen.getByRole("heading", { name: "Rajma Chawal Bowl" })).toBeInTheDocument();
    const rajmaImg = screen.getByRole("img", {
      name: "Rajma Chawal Bowl — vegetarian homemade dish",
    });
    expect(rajmaImg.getAttribute("src")).toContain("/_next/image");
    expect(resolveRenderedImageSource(rajmaImg)).toMatch(/\/images\/meals\/rajma-chawal\.jpg$/);
    expect(rajmaImg).toHaveAttribute("sizes", "108px");
    expect(screen.getByText("Only 3 portions left")).toBeInTheDocument();
    expect(screen.getByText("450g")).toBeInTheDocument();
    expect(screen.getByText("Contains Dairy")).toBeInTheDocument();

    const addBtn = screen.getByRole("button", { name: "Add Rajma Chawal Bowl" });
    expect(addBtn).toHaveTextContent(/ADD/i);
    expect(await axe(firstRender.container)).toHaveNoViolations();

    fireEvent.click(addBtn);
    expect(onAdjust).toHaveBeenCalledWith(1);

    firstRender.rerender(
      <ScheduleDishCard
        item={SAMPLE_DISH}
        quantity={2}
        slotDisabled={false}
        onAdjustQuantity={onAdjust}
      />
    );

    expect(screen.queryByRole("button", { name: "Add Rajma Chawal Bowl" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Rajma Chawal Bowl quantity")).toHaveTextContent("2");
    fireEvent.click(
      screen.getByRole("button", { name: "Decrease quantity for Rajma Chawal Bowl" })
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Increase quantity for Rajma Chawal Bowl" })
    );
    expect(onAdjust).toHaveBeenNthCalledWith(2, -1);
    expect(onAdjust).toHaveBeenNthCalledWith(3, 1);
    expect(await axe(firstRender.container)).toHaveNoViolations();
  });

  it("disables ADD control and marks item Sold out when remainingPortions is 0", async () => {
    const { container } = render(
      <ScheduleDishCard
        item={{ ...SAMPLE_DISH, remainingPortions: 0 }}
        quantity={0}
        slotDisabled={false}
        onAdjustQuantity={vi.fn()}
      />
    );

    expect(screen.getByText("Sold out")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Rajma Chawal Bowl" })).toBeDisabled();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("prefers custom photoUrl in resolveDishPhotoUrl & ScheduleDishCard and falls back cleanly across curated catalog", async () => {
    const customUrl = "https://cdn.example.test/kitchens/k1/dishes/custom-thali.jpg";
    expect(resolveDishPhotoUrl(customUrl, "Breakfast Box-breakfast")).toBe(customUrl);
    expect(resolveDishPhotoUrl(null, "Morning Meal-breakfast")).toBe(
      "/images/meals/aloo-paratha.jpg"
    );
    expect(resolveDishPhotoUrl("", "Evening Curry-dinner")).toBe(
      "/images/meals/paneer-lababdar.jpg"
    );
    expect(resolveDishPhotoUrl(undefined, "Chef Special")).toMatch(
      /^(?:\/images\/meals\/.+\.jpg|https:\/\/images\.unsplash\.com\/photo-.+)$/
    );

    const { container } = render(
      <main>
        <h1>Menu</h1>
        <h2>Meal Slots</h2>
        <ScheduleDishCard
          item={{ ...SAMPLE_DISH, photoUrl: customUrl, category: "dinner" }}
          quantity={0}
          slotDisabled={false}
          onAdjustQuantity={vi.fn()}
        />
        <ScheduleDishCard
          item={{
            ...SAMPLE_DISH,
            menuScheduleItemId: "msi-breakfast",
            name: "Ghar Special",
            category: "breakfast",
            imageUrl: null,
          }}
          quantity={0}
          slotDisabled={false}
          onAdjustQuantity={vi.fn()}
        />
      </main>
    );

    expect(
      screen.getByRole("img", { name: "Rajma Chawal Bowl — vegetarian homemade dish" })
    ).toHaveAttribute("src", customUrl);
    const gharSpecialImg = screen.getByRole("img", {
      name: "Ghar Special — vegetarian homemade dish",
    });
    expect(gharSpecialImg.getAttribute("src")).toContain("/_next/image");
    expect(resolveRenderedImageSource(gharSpecialImg)).toMatch(
      /\/images\/meals\/aloo-paratha\.jpg$/
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("reveals single 52px KitchenStickySubheader at top-0 lg:top-16 via IntersectionObserver sentinel and passes axe", async () => {
    let observerCallback: IntersectionObserverCallback | null = null;
    const observeMock = vi.fn();
    const disconnectMock = vi.fn();

    class MockIntersectionObserver implements IntersectionObserver {
      readonly root = null;
      readonly rootMargin = "0px";
      readonly scrollMargin = "0px";
      readonly thresholds = [0];

      constructor(cb: IntersectionObserverCallback) {
        observerCallback = cb;
      }

      observe = observeMock;
      unobserve = vi.fn();
      disconnect = disconnectMock;
      takeRecords = () => [];
    }

    vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);

    const { container, rerender, unmount } = render(
      <KitchenStickySubheader
        kitchenName="Annapurna Home Kitchen"
        kitchenSlug="annapurna-home-kitchen"
        baseUrl="https://example.test"
        isAcceptingOrders
      />
    );

    const sentinel = screen.getByTestId("kitchen-sticky-sentinel");
    expect(observeMock).toHaveBeenCalledWith(sentinel);

    const hiddenRegion = screen.getByRole("region", { hidden: true });
    expect(hiddenRegion).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("link", { name: "Back to kitchens", hidden: true })).toHaveAttribute(
      "tabindex",
      "-1"
    );
    expect(screen.getByRole("button", { name: "Share kitchen", hidden: true })).toHaveAttribute(
      "tabindex",
      "-1"
    );
    expect(await axe(container)).toHaveNoViolations();

    act(() => {
      // Safe test stub: KitchenStickySubheader only inspects `entry.isIntersecting`.
      observerCallback?.(
        [{ isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver
      );
    });

    const visibleRegion = screen.getByRole("region", {
      name: "Annapurna Home Kitchen quick navigation",
    });
    expect(visibleRegion).not.toHaveAttribute("aria-hidden");
    expect(visibleRegion).toHaveClass("top-0", "lg:top-16", "z-[var(--z-sticky)]");
    expect(visibleRegion.className).not.toContain("--header-mobile-height");
    expect(visibleRegion.className).not.toContain("--header-mobile-collapsed-height");
    expect(screen.getByRole("link", { name: "Back to kitchens" })).toHaveAttribute(
      "href",
      routes.public.kitchens
    );
    expect(screen.getByRole("button", { name: "Share kitchen" })).toBeInTheDocument();
    expect(screen.getByText("Open now")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    rerender(
      <KitchenStickySubheader kitchenName="Annapurna Home Kitchen" isAcceptingOrders={false} />
    );
    expect(screen.getByText("Paused")).toBeInTheDocument();

    unmount();
    expect(disconnectMock).toHaveBeenCalledTimes(1);
  });

  it("renders terracotta ScheduleStickyBar with cart bump animation, View Bag CTA, and zero axe violations", async () => {
    const { baseElement, container, rerender } = render(
      <ScheduleStickyBar {...makeStickyBarProps({ selectedCount: 0, subtotalPaise: 0 })} />
    );

    expect(screen.queryByRole("region", { name: "Mobile order bag bar" })).not.toBeInTheDocument();

    rerender(
      <ScheduleStickyBar {...makeStickyBarProps({ selectedCount: 1, subtotalPaise: 22950 })} />
    );

    const bar = screen.getByRole("region", { name: "Mobile order bag bar" });
    expect(bar.className).toContain("bg-primary");
    expect(bar).toHaveTextContent(/1 item/i);
    expect(container.querySelector(".cart-badge-bump")).not.toBeNull();
    expect(await axe(baseElement)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: /View Bag/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
