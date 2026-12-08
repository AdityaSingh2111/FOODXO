// @vitest-environment jsdom
// tests/components/mobile-bottom-nav.test.tsx
// Comprehensive unit, rAF scroll-hysteresis, zero-rerender, dark-mode, and vitest-axe tests for 5-tab MobileBottomNav.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Profiler } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pathnameRef } = vi.hoisted(() => ({
  pathnameRef: { current: "/" },
}));

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    prefetch: _prefetch,
    ...props
  }: React.ComponentProps<"a"> & { href: string; prefetch?: boolean | undefined }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => pathnameRef.current,
}));
vi.mock("@/server/actions/auth.actions", () => ({ signOutAction: vi.fn() }));

import {
  DESKTOP_DISCOVERY_LINKS,
  MOBILE_BOTTOM_NAV_ITEMS,
  isDiscoveryCartRoute,
  isNavPrefixActive,
  isTopLevelMobileNavRoute,
  normalizeNavPath,
} from "@/config/navigation";
import { MobileBottomNav } from "@/features/navigation/mobile-bottom-nav";
import { PortalShell } from "@/features/navigation/portal-shell";

function installViewportEnv({
  isMobile = true,
  reducedMotion = false,
}: { isMobile?: boolean; reducedMotion?: boolean } = {}): void {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches:
        (query === "(max-width: 1023px)" && isMobile) ||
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
  Object.defineProperty(window, "scrollY", {
    configurable: true,
    writable: true,
    value: 0,
  });
}

describe("MobileBottomNav 5-tab floating navigation & adaptive scroll", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pathnameRef.current = "/";
    document.documentElement.removeAttribute("data-theme");
    installViewportEnv({ isMobile: true, reducedMotion: false });
  });

  afterEach(() => {
    document.documentElement.removeAttribute("data-theme");
    vi.restoreAllMocks();
    cleanup();
  });

  it("centralizes 5 mobile routes and supports exact + nested active-route matching", () => {
    expect(MOBILE_BOTTOM_NAV_ITEMS).toHaveLength(5);
    expect(MOBILE_BOTTOM_NAV_ITEMS.map((item) => [item.label, item.href])).toEqual([
      ["Home", "/"],
      ["Kitchens", "/kitchens"],
      ["Tiffins", "/subscriptions"],
      ["Orders", "/orders"],
      ["Wallet", "/wallet"],
    ]);

    expect(DESKTOP_DISCOVERY_LINKS.map((item) => [item.label, item.href])).toEqual([
      ["Home", "/"],
      ["Kitchens", "/kitchens"],
      ["Tiffins", "/tiffins"],
      ["Orders", "/orders"],
    ]);

    expect(normalizeNavPath("/kitchens/")).toBe("/kitchens");
    expect(isTopLevelMobileNavRoute("/wallet/")).toBe(true);
    expect(isDiscoveryCartRoute("/")).toBe(true);
    expect(isDiscoveryCartRoute("/kitchens")).toBe(true);
    expect(isDiscoveryCartRoute("/wallet")).toBe(false);

    const [home, kitchens, tiffins, orders, wallet] = MOBILE_BOTTOM_NAV_ITEMS;
    expect(isNavPrefixActive("/", home!.matchPrefixes)).toBe(true);
    expect(isNavPrefixActive("/kitchens", home!.matchPrefixes)).toBe(false);

    expect(isNavPrefixActive("/kitchens", kitchens!.matchPrefixes)).toBe(true);
    expect(isNavPrefixActive("/kitchens/tiffin-ghar-demo", kitchens!.matchPrefixes)).toBe(true);
    expect(isNavPrefixActive("/localities/new-delhi", kitchens!.matchPrefixes)).toBe(true);

    expect(isNavPrefixActive("/subscriptions", tiffins!.matchPrefixes)).toBe(true);
    expect(isNavPrefixActive("/subscriptions/sub-1", tiffins!.matchPrefixes)).toBe(true);
    expect(isNavPrefixActive("/tiffins", tiffins!.matchPrefixes)).toBe(true);
    expect(isNavPrefixActive("/tiffins/new-delhi", tiffins!.matchPrefixes)).toBe(true);

    expect(isNavPrefixActive("/orders", orders!.matchPrefixes)).toBe(true);
    expect(isNavPrefixActive("/orders/ord-123", orders!.matchPrefixes)).toBe(true);

    expect(isNavPrefixActive("/wallet", wallet!.matchPrefixes)).toBe(true);
    expect(isNavPrefixActive("/wallet/history", wallet!.matchPrefixes)).toBe(true);
  });

  it("renders all 5 items with aria-current, touch target classes, and 0 axe violations in light & dark themes", async () => {
    pathnameRef.current = "/wallet";
    const { container, rerender } = render(<MobileBottomNav />);

    const nav = screen.getByRole("navigation", { name: "Mobile navigation" });
    expect(nav).toHaveAttribute("data-compact", "false");
    expect(screen.getAllByRole("link")).toHaveLength(5);

    const walletLink = screen.getByRole("link", { name: "Wallet" });
    expect(walletLink).toHaveAttribute("href", "/wallet");
    expect(walletLink).toHaveAttribute("aria-current", "page");
    expect(walletLink).toHaveClass(
      "min-h-[var(--control-hit-size)]",
      "min-w-[var(--control-hit-size)]"
    );
    expect(screen.getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
    expect(await axe(container)).toHaveNoViolations();

    // Verify dark mode token attribute renders cleanly with 0 axe violations.
    document.documentElement.setAttribute("data-theme", "dark");
    pathnameRef.current = "/orders";
    rerender(<MobileBottomNav />);
    expect(screen.getByRole("link", { name: "Orders" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Wallet" })).not.toHaveAttribute("aria-current");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("uses rAF-throttled passive scroll with directional hysteresis, overscroll clamping, route reset, and zero scroll re-renders", () => {
    const rafCallbacks: FrameRequestCallback[] = [];
    const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    const cancelSpy = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    const onRender = vi.fn();

    const { rerender, unmount } = render(
      <Profiler id="mobile-nav" onRender={onRender}>
        <MobileBottomNav />
      </Profiler>
    );

    const nav = screen.getByRole("navigation", { name: "Mobile navigation" });
    expect(nav).toHaveAttribute("data-compact", "false");
    expect(onRender).toHaveBeenCalledTimes(1);

    // Coalesce burst scroll events in the same frame into a single rAF callback.
    act(() => {
      window.scrollY = 40;
      window.dispatchEvent(new Event("scroll"));
      window.scrollY = 95;
      window.dispatchEvent(new Event("scroll"));
    });
    expect(rafSpy).toHaveBeenCalledTimes(1);

    act(() => {
      rafCallbacks.shift()?.(16);
    });
    expect(nav).toHaveAttribute("data-compact", "true");
    // Zero React re-renders triggered by scroll compaction.
    expect(onRender).toHaveBeenCalledTimes(1);

    // Minor upward jitter (< 18px hysteresis) stays compact.
    act(() => {
      window.scrollY = 82;
      window.dispatchEvent(new Event("scroll"));
      rafCallbacks.shift()?.(32);
    });
    expect(nav).toHaveAttribute("data-compact", "true");

    // Deliberate upward scroll (>= 18px) expands navigation.
    act(() => {
      window.scrollY = 62;
      window.dispatchEvent(new Event("scroll"));
      rafCallbacks.shift()?.(48);
    });
    expect(nav).toHaveAttribute("data-compact", "false");

    // Bottom overscroll clamp prevents rubber-band bounce from falsely expanding nav.
    const originalScrollHeight = Object.getOwnPropertyDescriptor(
      document.documentElement,
      "scrollHeight"
    );
    const originalInnerHeight = Object.getOwnPropertyDescriptor(window, "innerHeight");
    try {
      Object.defineProperty(document.documentElement, "scrollHeight", {
        configurable: true,
        value: 1400,
      });
      Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });

      act(() => {
        window.scrollY = 635;
        window.dispatchEvent(new Event("scroll"));
        rafCallbacks.shift()?.(64);
      });
      expect(nav).toHaveAttribute("data-compact", "true");

      act(() => {
        window.scrollY = 600;
        window.dispatchEvent(new Event("scroll"));
        rafCallbacks.shift()?.(80);
      });
      expect(nav).toHaveAttribute("data-compact", "true");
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

    // Navigating to a new route resets compact state back to expanded.
    pathnameRef.current = "/kitchens";
    rerender(
      <Profiler id="mobile-nav" onRender={onRender}>
        <MobileBottomNav />
      </Profiler>
    );
    expect(screen.getByRole("navigation", { name: "Mobile navigation" })).toHaveAttribute(
      "data-compact",
      "false"
    );

    // Pending rAF cancels cleanly on unmount.
    act(() => {
      window.scrollY = 160;
      window.dispatchEvent(new Event("scroll"));
    });
    unmount();
    expect(cancelSpy).toHaveBeenCalled();
  });

  it("skips scroll listeners on desktop (>= 1024px) viewports", () => {
    installViewportEnv({ isMobile: false, reducedMotion: false });
    const addSpy = vi.spyOn(window, "addEventListener");

    render(<MobileBottomNav />);
    const scrollCalls = addSpy.mock.calls.filter(([eventName]) => eventName === "scroll");
    expect(scrollCalls).toHaveLength(0);
  });

  it("applies identical floating capsule behavior, rAF scroll compaction, overflow active state, and zero axe violations to Chef & Admin PortalShell", async () => {
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

    const chefNav = [
      { id: "chef-overview", label: "Overview", href: "/chef", iconKey: "overview" as const },
      { id: "chef-prep", label: "Daily Prep", href: "/chef/prep", iconKey: "prep" as const },
      { id: "chef-menu", label: "Menu", href: "/chef/menu", iconKey: "menu" as const },
      {
        id: "chef-schedules",
        label: "Schedules",
        href: "/chef/schedules",
        iconKey: "schedules" as const,
      },
      { id: "chef-orders", label: "Orders", href: "/chef/orders", iconKey: "orders" as const },
      { id: "chef-settings", label: "Settings", href: "/settings", iconKey: "config" as const },
    ];

    pathnameRef.current = "/chef/orders";
    const { container, rerender } = render(
      <PortalShell
        portalTitle="Chef Portal"
        mobileRoleLabel="Chef"
        homeHref="/chef"
        navItems={chefNav}
        navAriaLabel="Chef navigation"
      >
        <h1>Chef Orders</h1>
      </PortalShell>
    );

    const chefBar = screen.getByRole("navigation", { name: "Chef navigation bottom bar" });
    expect(chefBar).toHaveAttribute("data-compact", "false");

    // Overflow active state highlights the More button when active route is inside overflow sheet.
    const moreBtn = screen.getByRole("button", { name: "More" });
    expect(moreBtn.className).toContain("text-[var(--mobile-nav-active-fg)]");

    act(() => {
      window.scrollY = 120;
      window.dispatchEvent(new Event("scroll"));
      while (rafCallbacks.length > 0) {
        rafCallbacks.shift()?.(16);
      }
    });
    expect(chefBar).toHaveAttribute("data-compact", "true");

    // Switching route resets adaptive scroll compaction back to expanded.
    pathnameRef.current = "/chef/prep";
    rerender(
      <PortalShell
        portalTitle="Chef Portal"
        mobileRoleLabel="Chef"
        homeHref="/chef"
        navItems={chefNav}
        navAriaLabel="Chef navigation"
      >
        <h1>Chef Prep</h1>
      </PortalShell>
    );
    expect(chefBar).toHaveAttribute("data-compact", "false");
    expect(await axe(container)).toHaveNoViolations();

    // Admin portal with dark theme + More sheet open passes axe cleanly.
    document.documentElement.setAttribute("data-theme", "dark");
    pathnameRef.current = "/admin/config";
    const adminNav = [
      { id: "admin-ov", label: "Overview", href: "/admin", iconKey: "overview" as const },
      { id: "admin-pay", label: "Payments", href: "/admin/payments", iconKey: "payments" as const },
      { id: "admin-par", label: "Partners", href: "/admin/partners", iconKey: "partners" as const },
      { id: "admin-ref", label: "Refunds", href: "/admin/refunds", iconKey: "refunds" as const },
      { id: "admin-payo", label: "Payouts", href: "/admin/payouts", iconKey: "payouts" as const },
      { id: "admin-cfg", label: "Config", href: "/admin/config", iconKey: "config" as const },
    ];
    rerender(
      <PortalShell
        portalTitle="Operations Admin"
        mobileRoleLabel="Admin"
        showAal2Badge
        homeHref="/admin"
        navItems={adminNav}
        navAriaLabel="Admin navigation"
      >
        <h1>Admin Config</h1>
      </PortalShell>
    );

    const adminBar = screen.getByRole("navigation", { name: "Admin navigation bottom bar" });
    expect(adminBar).toHaveAttribute("data-compact", "false");
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(
      await screen.findByRole("navigation", { name: "Admin navigation overflow" })
    ).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
