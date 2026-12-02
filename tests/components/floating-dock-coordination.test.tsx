// @vitest-environment jsdom
// tests/components/floating-dock-coordination.test.tsx
// Unit, component, and vitest-axe tests verifying the Single Floating Dock Rule across mobile shell chrome.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pathnameRef } = vi.hoisted(() => ({ pathnameRef: { current: "/" } }));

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
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock("@/server/actions/auth.actions", () => ({ signOutAction: vi.fn() }));

import { ScheduleStickyBar } from "@/features/discovery/schedule-sticky-bar";
import { MarketplaceShell } from "@/features/navigation/marketplace-shell";
import { PwaInstallBanner } from "@/features/pwa/pwa-install-banner";
import { clearSessionCart, syncSessionCart } from "@/lib/cart/session-cart";
import { recordPwaPageView, resetPwaInstallStoreForTests } from "@/lib/pwa/pwa-install-store";
import {
  resetFloatingDockStoreForTests,
  useRegisterFloatingDock,
} from "@/lib/ui/floating-dock-store";

import { KITCHEN_ID, LUNCH_ID, VEG_ID } from "./helpers/storefront-cart-fixtures";

function installMobileEnv(): void {
  Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
  Object.defineProperty(window.navigator, "userAgent", {
    configurable: true,
    value: "Mozilla/5.0 (Linux; Android 14) Chrome/125.0.0.0 Mobile Safari/537.36",
  });
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: query === "(max-width: 1023px)" || query === "(max-width: 767px)",
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => true),
    })),
  });
  Element.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
  HTMLElement.prototype.releasePointerCapture = vi.fn();
}

function triggerEngagedInstallPrompt(): void {
  const evt = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
    prompt: vi.fn().mockResolvedValue(undefined),
    userChoice: Promise.resolve({ outcome: "dismissed" as const }),
  });
  window.dispatchEvent(evt);
  recordPwaPageView("/kitchens");
}

function DummyDock({ active }: { active: boolean }) {
  useRegisterFloatingDock(active);
  return active ? <div data-testid="dummy-dock">Active Dock</div> : null;
}

describe("Prompt 19-A Single Floating Dock Coordination", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pathnameRef.current = "/";
    window.sessionStorage.clear();
    window.localStorage.clear();
    clearSessionCart();
    resetFloatingDockStoreForTests();
    resetPwaInstallStoreForTests();
    installMobileEnv();
  });

  afterEach(() => {
    cleanup();
  });

  it("enforces max 1 floating dock on mobile (<lg): Cart Bar yields ActiveOrderPill until cart clears, without PwaInstallBanner collisions", async () => {
    syncSessionCart(
      KITCHEN_ID,
      LUNCH_ID,
      { [VEG_ID]: 2 },
      {
        kitchenName: "Tiffin Ghar Kitchen",
        kitchenSlug: "tiffin-ghar-demo",
        itemsById: {
          [VEG_ID]: { name: "Dal Tadka", unitPricePaise: 14000, dietaryType: "veg", maxAllowed: 4 },
        },
      }
    );

    const { rerender, baseElement } = render(
      <>
        <MarketplaceShell isAuthenticated={false}>
          <h1>Home Discovery</h1>
        </MarketplaceShell>
        <PwaInstallBanner />
      </>
    );

    act(triggerEngagedInstallPrompt);
    expect(screen.getByTestId("mobile-floating-cart-bar")).toHaveTextContent("2 items · ₹280");
    expect(screen.queryByTestId("pwa-install-banner")).toBeNull();

    const activeOrder = {
      id: "ord-1",
      orderNumber: "ORD-1",
      status: "preparing" as const,
      kitchenName: "Tiffin Ghar Kitchen",
      totalPaise: 28000,
    };
    rerender(
      <>
        <MarketplaceShell isAuthenticated activeOrder={activeOrder}>
          <h1>Home Discovery</h1>
        </MarketplaceShell>
        <PwaInstallBanner />
      </>
    );
    const dockContainer = screen.getByTestId("mobile-bottom-dock");
    expect(dockContainer).toHaveClass("flex-col", "gap-2");
    expect(screen.getByTestId("mobile-floating-cart-bar")).toBeVisible();
    expect(screen.queryByRole("complementary", { name: "Active order tracker" })).toBeNull();
    expect(screen.queryByTestId("pwa-install-banner")).toBeNull();
    expect(await axe(baseElement)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: "View Cart" }));
    expect(await screen.findByTestId("global-cart-drawer")).toBeVisible();
    expect(await axe(baseElement)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: "Close sheet" }));
    act(() => clearSessionCart());
    expect(screen.queryByTestId("mobile-floating-cart-bar")).toBeNull();
    expect(screen.getByRole("complementary", { name: "Active order tracker" })).toBeVisible();
    expect(screen.queryByTestId("pwa-install-banner")).toBeNull();
  });

  it("mounts ScheduleStickyBar and PwaInstallGuideSheet listeners with zero popup interference", () => {
    pathnameRef.current = "/kitchens/tiffin-ghar-demo";
    const { rerender } = render(
      <main>
        <h1>Storefront</h1>
        <ScheduleStickyBar
          kitchenName="Tiffin Ghar Kitchen"
          activeScheduleLabel="Lunch · Mon, 30 Nov"
          entries={[]}
          selectedCount={1}
          subtotalPaise={14000}
          minOrderPaise={10000}
          freeDeliveryThresholdPaise={49900}
          slotDisabled={false}
          canProceed
          checkoutHref="/checkout"
          onAdjustQuantity={vi.fn()}
        />
        <PwaInstallBanner />
      </main>
    );

    act(triggerEngagedInstallPrompt);
    const bar = screen.getByRole("region", { name: "Mobile order bag bar" });
    expect(bar).toHaveClass("bottom-[calc(0.75rem+env(safe-area-inset-bottom))]");
    expect(screen.queryByTestId("pwa-install-banner")).toBeNull();

    rerender(
      <main>
        <h1>Dock Reset</h1>
        <DummyDock active={false} />
        <PwaInstallBanner />
      </main>
    );
    expect(screen.queryByTestId("pwa-install-banner")).toBeNull();
  });
});
