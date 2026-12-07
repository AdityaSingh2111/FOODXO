// @vitest-environment jsdom
// tests/components/consumer-shell-polish.test.tsx
// Unit, component, and vitest-axe WCAG tests for Prompt 19-A header, search, bottom nav, and 2-column footer.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pathnameRef, pushMock } = vi.hoisted(() => ({
  pathnameRef: { current: "/" },
  pushMock: vi.fn(),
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
    refresh: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock("@/server/actions/auth.actions", () => ({ signOutAction: vi.fn() }));

import { BrandFooter } from "@/components/brand/brand-footer";
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetTitle,
  Button,
} from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { HeaderSearchBar } from "@/features/navigation/header-search-bar";
import { MarketplaceHeader } from "@/features/navigation/marketplace-header";
import { MobileBottomNav, isTopLevelMobileNavRoute } from "@/features/navigation/mobile-bottom-nav";
import { clearSessionCart, syncSessionCart } from "@/lib/cart/session-cart";

import { KITCHEN_ID, LUNCH_ID, VEG_ID } from "./helpers/storefront-cart-fixtures";

function installEnvMocks(belowLg = true, reducedMotion = false): void {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches:
        ((query === "(max-width: 1023px)" || query === "(max-width: 767px)") && belowLg) ||
        (query === "(prefers-reduced-motion: reduce)" && reducedMotion),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => true),
    })),
  });
  Object.defineProperty(window, "scrollY", { configurable: true, writable: true, value: 0 });
  Element.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
  HTMLElement.prototype.releasePointerCapture = vi.fn();
}

describe("Prompt 19-A Flagship Consumer Shell Polish", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pathnameRef.current = "/";
    window.sessionStorage.clear();
    clearSessionCart();
    installEnvMocks(true, false);
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it("enforces route-aware MobileBottomNav visibility on top-level tabs only with 0 axe violations", async () => {
    for (const r of ["/", "/kitchens", "/orders", "/subscriptions"]) {
      expect(isTopLevelMobileNavRoute(r)).toBe(true);
    }
    for (const r of [
      "/kitchens/demo",
      "/checkout",
      "/orders/123",
      "/support",
      "/terms",
      "/privacy-policy",
    ]) {
      expect(isTopLevelMobileNavRoute(r)).toBe(false);
    }

    const { rerender, baseElement } = render(<MobileBottomNav />);
    expect(screen.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible();
    expect(await axe(baseElement)).toHaveNoViolations();

    for (const hiddenRoute of ["/kitchens/demo", "/checkout", "/support"]) {
      pathnameRef.current = hiddenRoute;
      rerender(<MobileBottomNav />);
      expect(screen.queryByRole("navigation", { name: "Mobile navigation" })).toBeNull();
    }
  });

  it("applies micro-physics on Button and BottomSheet, collapses fixed mobile Row 1 without jitter or overscroll bounce, and bumps Cart badge", async () => {
    const { container } = render(
      <div>
        <MarketplaceHeader isAuthenticated={false} />
        <Button>Tap</Button>
      </div>
    );

    expect(screen.getByRole("banner")).toHaveClass(
      "fixed",
      "inset-x-0",
      "top-0",
      "lg:sticky",
      "pt-[env(safe-area-inset-top)]"
    );
    expect(screen.getByTestId("marketplace-header-spacer")).toHaveClass(
      "h-[calc(var(--header-mobile-height)+env(safe-area-inset-top))]",
      "lg:hidden"
    );
    expect(screen.getByTestId("mobile-account-trigger")).toBeInTheDocument();
    expect(screen.getByTestId("header-location-pill")).toHaveTextContent("Select area");
    expect(screen.getByRole("button", { name: "Tap" })).toHaveClass("active:scale-[0.97]");

    const row1 = screen.getByTestId("header-row-1");
    expect(row1).toHaveAttribute("data-collapsed", "false");

    act(() => {
      window.scrollY = 120;
      window.dispatchEvent(new Event("scroll"));
    });
    expect(row1).toHaveAttribute("data-collapsed", "true");

    // Small upward jitter (< 16px hysteresis) keeps Row 1 collapsed.
    act(() => {
      window.scrollY = 108;
      window.dispatchEvent(new Event("scroll"));
    });
    expect(row1).toHaveAttribute("data-collapsed", "true");

    // Deliberate upward scroll (>= 16px from deepest point) expands Row 1.
    act(() => {
      window.scrollY = 90;
      window.dispatchEvent(new Event("scroll"));
    });
    expect(row1).toHaveAttribute("data-collapsed", "false");

    // Bottom rubber-band overscroll rebound (> maxScrollY -> maxScrollY) stays collapsed.
    const originalScrollHeight = Object.getOwnPropertyDescriptor(
      document.documentElement,
      "scrollHeight"
    );
    const originalInnerHeight = Object.getOwnPropertyDescriptor(window, "innerHeight");
    try {
      Object.defineProperty(document.documentElement, "scrollHeight", {
        configurable: true,
        value: 1200,
      });
      Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });

      act(() => {
        window.scrollY = 425;
        window.dispatchEvent(new Event("scroll"));
      });
      expect(row1).toHaveAttribute("data-collapsed", "true");

      act(() => {
        window.scrollY = 400;
        window.dispatchEvent(new Event("scroll"));
      });
      expect(row1).toHaveAttribute("data-collapsed", "true");
    } finally {
      if (originalScrollHeight) {
        Object.defineProperty(document.documentElement, "scrollHeight", originalScrollHeight);
      } else {
        delete (document.documentElement as { scrollHeight?: number }).scrollHeight;
      }
      if (originalInnerHeight) {
        Object.defineProperty(window, "innerHeight", originalInnerHeight);
      }
    }

    act(() => syncSessionCart(KITCHEN_ID, LUNCH_ID, { [VEG_ID]: 1 }));
    act(() => syncSessionCart(KITCHEN_ID, LUNCH_ID, { [VEG_ID]: 2 }));
    expect(screen.getByTestId("header-cart-badge")).toHaveClass("cart-badge-bump");
    expect(await axe(container)).toHaveNoViolations();

    cleanup();
    const sheetRender = render(
      <BottomSheet open>
        <BottomSheetContent>
          <BottomSheetTitle>Sheet Title</BottomSheetTitle>
          <BottomSheetDescription>Scrollable drawer description</BottomSheetDescription>
          <p>Scrollable drawer body</p>
        </BottomSheetContent>
      </BottomSheet>
    );
    expect(sheetRender.baseElement.querySelector(".overscroll-y-contain")).not.toBeNull();
    expect(await axe(sheetRender.baseElement)).toHaveNoViolations();
  });

  it("rotates HeaderSearchBar craving hints every 3.2s unless focused or reduced-motion", () => {
    vi.useFakeTimers();
    const { rerender } = render(<HeaderSearchBar />);
    const input = screen.getByRole("searchbox", { name: "Search dishes or kitchens" });

    expect(input).toHaveAttribute("placeholder", 'Search "Dal Tadka"');
    act(() => vi.advanceTimersByTime(3200));
    expect(input).toHaveAttribute("placeholder", 'Search "Weekly Tiffin"');
    act(() => vi.advanceTimersByTime(3200));
    expect(input).toHaveAttribute("placeholder", 'Search "Paneer Thali"');
    act(() => vi.advanceTimersByTime(3200));
    expect(input).toHaveAttribute("placeholder", 'Search "Aloo Paratha"');

    fireEvent.focus(input);
    act(() => vi.advanceTimersByTime(6400));
    expect(input).toHaveAttribute("placeholder", 'Search "Aloo Paratha"');
    fireEvent.blur(input);

    installEnvMocks(true, true);
    rerender(<HeaderSearchBar />);
    expect(input).toHaveAttribute("placeholder", 'Search "Dal Tadka"');
    act(() => vi.advanceTimersByTime(6400));
    expect(input).toHaveAttribute("placeholder", 'Search "Dal Tadka"');
  });

  it("renders structured 2-column BrandFooter with plain-English links, sign-off band, and 0 axe violations", async () => {
    const { container, rerender } = render(<BrandFooter />);
    expect(screen.getByRole("contentinfo")).toHaveClass("pb-24");

    const links = [
      ["Home Kitchens", "/kitchens"],
      ["Daily Tiffins", "/tiffins"],
      ["Help & Support", "/support"],
      [`Cook with ${brandConfig.name}`, "/partner"],
      ["Terms", "/terms"],
      ["Privacy Policy", "/privacy-policy"],
      ["Refund Policy", "/refund-policy"],
      ["Food Safety", "/food-safety"],
    ] as const;
    for (const [label, href] of links) {
      expect(screen.getByRole("link", { name: label })).toHaveAttribute("href", href);
    }
    expect(screen.queryByRole("link", { name: "Track Orders" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Chef Login" })).toBeNull();

    expect(screen.getByRole("button", { name: "Install App" })).toBeVisible();
    expect(screen.getByText(brandConfig.description)).toBeVisible();
    expect(screen.getByText(brandConfig.supportingMessage)).toBeVisible();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getAllByText(brandConfig.name)).toHaveLength(1);
    expect(screen.getByRole("link", { name: `${brandConfig.name} home` })).toHaveAttribute(
      "href",
      "/"
    );
    expect(await axe(container)).toHaveNoViolations();

    rerender(<BrandFooter hasBottomNav={false} />);
    expect(screen.getByRole("contentinfo")).toHaveClass("pb-6");
  });
});
