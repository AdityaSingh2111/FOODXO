// @vitest-environment jsdom
// tests/components/header-and-cart-drawer.test.tsx
// Component interaction & vitest-axe WCAG tests for GlobalCartDrawer, HeaderSearchBar, VegModeToggle, and MarketplaceHeader.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pushMock, refreshMock, pathnameRef } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
  pathnameRef: { current: "/" },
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
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock("@/server/actions/auth.actions", () => ({ signOutAction: vi.fn() }));

import { GlobalCartDrawer } from "@/features/cart/global-cart-drawer";
import { HeaderSearchBar } from "@/features/navigation/header-search-bar";
import { MarketplaceHeader } from "@/features/navigation/marketplace-header";
import { VegModeToggle } from "@/features/navigation/veg-mode-toggle";
import { clearSessionCart, syncSessionCart } from "@/lib/cart/session-cart";
import { VEG_MODE_COOKIE_NAME, setVegMode } from "@/lib/preferences/veg-mode";

function installDomMocks(matchesMobile: boolean): void {
  const noop = vi.fn();
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: matchesMobile,
      media: query,
      onchange: null,
      addListener: noop,
      removeListener: noop,
      addEventListener: noop,
      removeEventListener: noop,
      dispatchEvent: vi.fn(() => true),
    })),
  });
  Element.prototype.scrollIntoView = noop;
  HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
  HTMLElement.prototype.releasePointerCapture = noop;
}

const KITCHEN_ID = "11111111-1111-4111-8111-111111111111";
const SCHEDULE_ID = "22222222-2222-4222-8222-222222222222";
const ITEM_ID = "33333333-3333-4333-8333-333333333333";

function seedPopulatedCart(qty = 2) {
  syncSessionCart(
    KITCHEN_ID,
    SCHEDULE_ID,
    { [ITEM_ID]: qty },
    {
      kitchenName: "Tiffin Ghar Kitchen",
      kitchenSlug: "tiffin-ghar-demo",
      scheduleLabel: "Lunch · Mon, 30 Nov",
      itemsById: {
        [ITEM_ID]: {
          name: "Rajma Chawal Bowl",
          unitPricePaise: 14000,
          dietaryType: "veg",
          maxAllowed: 3,
        },
      },
    }
  );
}

describe("GlobalCartDrawer, HeaderSearchBar, and Sliding VegModeToggle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
    document.cookie = `${VEG_MODE_COOKIE_NAME}=; path=/; max-age=0`;
    pathnameRef.current = "/";
    window.history.replaceState(null, "", "/");
    clearSessionCart();
    installDomMocks(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it("renders GlobalCartDrawer empty state with Browse Kitchens CTA and passes axe", async () => {
    const { baseElement } = render(<GlobalCartDrawer open onOpenChange={vi.fn()} />);

    expect(
      await screen.findByText(
        /Your tiffin box is empty — pick fresh homestyle meals or a daily tiffin plan/i
      )
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Browse Kitchens" })).toHaveAttribute(
      "href",
      "/kitchens"
    );
    expect(await axe(baseElement)).toHaveNoViolations();
  });

  it("renders populated GlobalCartDrawer on desktop & mobile, steps quantities, clears bag, and passes axe", async () => {
    seedPopulatedCart(2);
    const { baseElement, rerender } = render(<GlobalCartDrawer open onOpenChange={vi.fn()} />);

    expect(await screen.findByText("Tiffin Ghar Kitchen")).toBeVisible();
    expect(screen.getByText("Lunch · Mon, 30 Nov")).toBeVisible();
    expect(screen.getByText("Rajma Chawal Bowl")).toBeVisible();
    expect(screen.getAllByText("₹280")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Kitchen menu" })).toHaveAttribute(
      "href",
      "/kitchens/tiffin-ghar-demo"
    );
    expect(screen.getByRole("link", { name: "Proceed to Checkout" })).toHaveAttribute(
      "href",
      expect.stringContaining(`/checkout?kitchenId=${KITCHEN_ID}&scheduleId=${SCHEDULE_ID}`)
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Increase quantity for Rajma Chawal Bowl" })
    );
    expect(screen.getAllByText("₹420")).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: "Increase quantity for Rajma Chawal Bowl" })
    ).toBeDisabled();

    fireEvent.click(
      screen.getByRole("button", { name: "Decrease quantity for Rajma Chawal Bowl" })
    );
    expect(screen.getAllByText("₹280")).toHaveLength(2);
    expect(await axe(baseElement)).toHaveNoViolations();

    // Verify mobile BottomSheet branch (< md) also renders cleanly with 0 axe violations
    installDomMocks(true);
    rerender(<GlobalCartDrawer open onOpenChange={vi.fn()} />);
    expect(await screen.findByTestId("global-cart-drawer")).toBeVisible();
    expect(await axe(baseElement)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: "Clear bag" }));
    expect(screen.getByRole("link", { name: "Browse Kitchens" })).toHaveAttribute(
      "href",
      "/kitchens"
    );
  });

  it("submits HeaderSearchBar on / and debounces 200ms on /kitchens preserving filters", async () => {
    const { container, rerender } = render(
      <HeaderSearchBar activeLocalitySlug="central-sector-demo" />
    );
    const input = screen.getByRole("searchbox", { name: "Search dishes or kitchens" });
    expect(input).toHaveAttribute("placeholder", 'Search "Dal Tadka"');
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.submit(screen.getByRole("search", { name: "Search dishes or kitchens" }));
    expect(pushMock).toHaveBeenLastCalledWith("/kitchens");

    fireEvent.change(input, { target: { value: "  paneer  " } });
    fireEvent.submit(screen.getByRole("search"));
    expect(pushMock).toHaveBeenLastCalledWith("/kitchens?q=paneer&locality=central-sector-demo");

    // On /kitchens: 200ms debounce preserves active query params and clear resets ?q=
    pathnameRef.current = "/kitchens";
    window.history.replaceState(null, "", "/kitchens?diet=pure_veg&lat=28.613900&lng=77.209000");
    rerender(<HeaderSearchBar initialQuery="" />);
    vi.useFakeTimers();

    fireEvent.change(screen.getByRole("searchbox", { name: "Search dishes or kitchens" }), {
      target: { value: "dal" },
    });
    expect(pushMock).toHaveBeenCalledTimes(2);
    act(() => {
      vi.advanceTimersByTime(210);
    });
    expect(pushMock).toHaveBeenLastCalledWith(
      "/kitchens?diet=pure_veg&lat=28.613900&lng=77.209000&q=dal"
    );

    vi.useRealTimers();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(pushMock).toHaveBeenLastCalledWith(
      "/kitchens?diet=pure_veg&lat=28.613900&lng=77.209000"
    );
  });

  it("renders Zomato-style sliding VegModeToggle switch and opens GlobalCartDrawer from Header", async () => {
    const { container } = render(<VegModeToggle />);
    const vegSwitch = screen.getByRole("switch", { name: "Veg Mode" });
    expect(vegSwitch).toHaveAttribute("aria-checked", "false");
    expect(vegSwitch).toHaveTextContent("VEG");
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(vegSwitch);
    expect(vegSwitch).toHaveAttribute("aria-checked", "true");
    expect(refreshMock).toHaveBeenCalledTimes(1);

    cleanup();
    setVegMode(false);
    seedPopulatedCart(1);
    const { baseElement } = render(
      <MarketplaceHeader
        isAuthenticated={false}
        localities={[{ id: "l1", slug: "central-sector-demo", name: "Central Sector Demo" }]}
      />
    );
    expect(screen.queryByRole("link", { name: "Search" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("veg-mode-feedback")).toBeNull();
    const headerSwitch = screen.getByRole("switch", { name: "Veg Mode" });
    fireEvent.click(headerSwitch);
    const headerToast = screen.getByTestId("veg-mode-feedback");
    expect(headerToast).toHaveClass("pointer-events-none", "z-[var(--z-toast)]");
    expect(headerToast).toHaveTextContent("Pure Veg Mode ON · Showing 100% vegetarian kitchens");
    fireEvent.click(headerSwitch);
    expect(screen.getByTestId("veg-mode-feedback")).toHaveTextContent(
      "Veg Mode OFF · Showing all dishes"
    );
    expect(await axe(baseElement)).toHaveNoViolations();
    fireEvent.click(screen.getByTestId("header-cart-button"));
    expect(await screen.findByText("Rajma Chawal Bowl")).toBeVisible();
    expect(await axe(baseElement)).toHaveNoViolations();
  });
});
