// @vitest-environment jsdom
// tests/components/mobile-chrome-modes.test.tsx
// Component & vitest-axe WCAG tests for Prompt 25-A 4-mode mobile chrome, footer purge, dock arbitration, and skeleton CLS.

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pathnameRef } = vi.hoisted(() => ({ pathnameRef: { current: "/" } }));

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
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/server/actions/auth.actions", () => ({ signOutAction: vi.fn() }));

import RootLoading from "@/app/loading";
import CustomerOrdersLoading from "@/app/orders/loading";
import { MobileHeaderHelpLink } from "@/features/navigation/compact-mobile-header";
import { MarketplaceShell } from "@/features/navigation/marketplace-shell";
import { clearSessionCart, syncSessionCart } from "@/lib/cart/session-cart";
import { resetFloatingDockStoreForTests } from "@/lib/ui/floating-dock-store";

import {
  KITCHEN_ID,
  LUNCH_ID,
  VEG_ID,
  installCartTestDomMocks,
} from "./helpers/storefront-cart-fixtures";

const ACTIVE_ORDER = {
  id: "ord-1",
  orderNumber: "ORD-2026-0001",
  status: "preparing" as const,
  kitchenName: "Tiffin Ghar Kitchen",
  totalPaise: 28000,
};

function seedCartItem(): void {
  syncSessionCart(
    KITCHEN_ID,
    LUNCH_ID,
    { [VEG_ID]: 1 },
    {
      kitchenName: "Tiffin Ghar Kitchen",
      kitchenSlug: "tiffin-ghar-demo",
      itemsById: {
        [VEG_ID]: { name: "Dal Tadka", unitPricePaise: 14000, dietaryType: "veg", maxAllowed: 4 },
      },
    }
  );
}

describe("Prompt 25-A Four-Mode Mobile Chrome & Footer/Dock Rules", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pathnameRef.current = "/";
    window.sessionStorage.clear();
    clearSessionCart();
    resetFloatingDockStoreForTests();
    installCartTestDomMocks(true);
  });

  afterEach(cleanup);

  it("gates BrandFooter in discovery mode: desktop-only on / and /kitchens", async () => {
    pathnameRef.current = "/";
    const home = render(
      <MarketplaceShell isAuthenticated={false} chromeMode="discovery">
        <h1>Home Discovery</h1>
      </MarketplaceShell>
    );
    expect(screen.getByTestId("marketplace-header-spacer")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Mobile navigation" })).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toHaveClass("hidden", "lg:block", "pb-6");
    expect(screen.getByRole("main")).toHaveClass("pb-24", "lg:pb-12");
    expect(await axe(home.container)).toHaveNoViolations();
    home.unmount();

    pathnameRef.current = "/kitchens";
    const dir = render(
      <MarketplaceShell isAuthenticated={false} chromeMode="discovery">
        <h1>Home Kitchens</h1>
      </MarketplaceShell>
    );
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Mobile navigation" })).toBeInTheDocument();
    expect(await axe(dir.container)).toHaveNoViolations();
  });

  it("renders consumer-tab 56px header on /orders & /subscriptions with zero footer and zero floating cart bar", async () => {
    seedCartItem();
    pathnameRef.current = "/orders";
    const orders = render(
      <MarketplaceShell
        isAuthenticated
        chromeMode="consumer-tab"
        mobileHeader={{ title: "Your Orders", showAccount: true }}
        activeOrder={ACTIVE_ORDER}
      >
        <h1>Your orders</h1>
      </MarketplaceShell>
    );
    expect(screen.getByTestId("compact-mobile-header")).toHaveAttribute(
      "data-chrome-mode",
      "consumer-tab"
    );
    expect(screen.queryByTestId("marketplace-header-spacer")).toBeNull();
    expect(screen.queryByRole("contentinfo")).toBeNull();
    expect(screen.queryByTestId("mobile-floating-cart-bar")).toBeNull();
    expect(screen.queryByRole("complementary", { name: "Active order tracker" })).toBeNull();
    expect(screen.getByRole("navigation", { name: "Mobile navigation" })).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveClass("pb-24", "lg:pb-12");
    expect(await axe(orders.container)).toHaveNoViolations();
    orders.unmount();

    pathnameRef.current = "/subscriptions";
    const subs = render(
      <MarketplaceShell
        isAuthenticated
        chromeMode="consumer-tab"
        mobileHeader={{ title: "My Tiffins", showAccount: true }}
        activeOrder={ACTIVE_ORDER}
      >
        <h1>My Tiffins</h1>
      </MarketplaceShell>
    );
    expect(screen.queryByTestId("mobile-floating-cart-bar")).toBeNull();
    expect(screen.getByRole("complementary", { name: "Active order tracker" })).toBeVisible();
    expect(await axe(subs.container)).toHaveNoViolations();
    subs.unmount();

    pathnameRef.current = "/wallet";
    const wallet = render(
      <MarketplaceShell
        isAuthenticated
        chromeMode="consumer-tab"
        mobileHeader={{ title: "FOODXO Credits", showAccount: true }}
        activeOrder={ACTIVE_ORDER}
      >
        <h1>FOODXO Credits</h1>
      </MarketplaceShell>
    );
    expect(screen.queryByRole("contentinfo")).toBeNull();
    expect(screen.getByRole("navigation", { name: "Mobile navigation" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Wallet" })).toHaveAttribute("aria-current", "page");
    expect(await axe(wallet.container)).toHaveNoViolations();
  });

  it("suppresses header/footer/docks cleanly in transactional mode across checkout, order detail, and storefront", async () => {
    seedCartItem();
    pathnameRef.current = "/orders/ord-1";
    const detail = render(
      <MarketplaceShell
        isAuthenticated
        chromeMode="transactional"
        mobileHeader={{
          title: "ORD-2026-0001",
          backHref: "/orders",
          backLabel: "Back to your orders",
          showAccount: false,
          rightSlot: <MobileHeaderHelpLink />,
        }}
        activeOrder={ACTIVE_ORDER}
      >
        <h1>Order Tracking</h1>
      </MarketplaceShell>
    );
    expect(screen.getByTestId("compact-mobile-header")).toHaveTextContent("ORD-2026-0001");
    expect(screen.getByRole("link", { name: "Back to your orders" })).toHaveAttribute(
      "href",
      "/orders"
    );
    expect(screen.getByRole("link", { name: "Help" })).toHaveAttribute("href", "/support");
    expect(screen.queryByRole("contentinfo")).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Mobile navigation" })).toBeNull();
    expect(screen.queryByTestId("mobile-floating-cart-bar")).toBeNull();
    expect(screen.queryByRole("complementary", { name: "Active order tracker" })).toBeNull();
    expect(screen.getByRole("main")).toHaveClass("pb-8", "lg:pb-12");
    expect(await axe(detail.container)).toHaveNoViolations();
    detail.unmount();

    pathnameRef.current = "/checkout";
    const checkout = render(
      <MarketplaceShell
        isAuthenticated
        chromeMode="transactional"
        hasStickyActionBar
        mobileHeader={{ title: "Checkout", backHref: "/kitchens/demo", showAccount: false }}
        activeOrder={ACTIVE_ORDER}
      >
        <h1>Checkout</h1>
      </MarketplaceShell>
    );
    expect(screen.getByRole("main")).toHaveClass("pb-24", "lg:pb-12");
    expect(screen.queryByRole("contentinfo")).toBeNull();
    expect(await axe(checkout.container)).toHaveNoViolations();
    checkout.unmount();

    pathnameRef.current = "/kitchens/demo";
    const storefront = render(
      <MarketplaceShell
        isAuthenticated={false}
        chromeMode="transactional"
        mobileHeader={false}
        hasStickyActionBar
      >
        <h1>Storefront</h1>
      </MarketplaceShell>
    );
    expect(screen.queryByTestId("compact-mobile-header")).toBeNull();
    expect(screen.queryByTestId("marketplace-header-spacer")).toBeNull();
    expect(screen.queryByRole("contentinfo")).toBeNull();
    expect(await axe(storefront.container)).toHaveNoViolations();
  });

  it("renders editorial BrandFooter with pb-6 clearance and matches 113px/56px skeleton heights", async () => {
    pathnameRef.current = "/support";
    const editorial = render(
      <MarketplaceShell
        isAuthenticated={false}
        chromeMode="editorial"
        mobileHeader={{ title: "Help & Support", backHref: "/", showAccount: true }}
      >
        <h1>Help &amp; Support Hub</h1>
      </MarketplaceShell>
    );
    expect(screen.getByRole("contentinfo")).toHaveClass("pb-6");
    expect(screen.getByRole("main")).toHaveClass("pb-6", "lg:pb-12");
    expect(screen.queryByRole("navigation", { name: "Mobile navigation" })).toBeNull();
    expect(await axe(editorial.container)).toHaveNoViolations();
    editorial.unmount();

    const discoverySkel = render(<RootLoading />);
    expect(discoverySkel.getByTestId("loading-skeleton-header")).toHaveClass(
      "h-[calc(var(--header-mobile-height)+env(safe-area-inset-top))]",
      "lg:h-16"
    );
    discoverySkel.unmount();

    const compactSkel = render(<CustomerOrdersLoading />);
    expect(compactSkel.getByTestId("loading-skeleton-header")).toHaveClass(
      "h-[calc(3.5rem+env(safe-area-inset-top))]",
      "lg:h-16"
    );
  });
});
