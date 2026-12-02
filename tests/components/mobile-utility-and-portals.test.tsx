// @vitest-environment jsdom
// tests/components/mobile-utility-and-portals.test.tsx
// Prompt 25-C mobile fold, collapsible policy, Support priority ordering, 52px PortalShell, and Chef checks.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/chef/prep",
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock("@/server/actions/auth.actions", () => ({ signOutAction: vi.fn() }));
vi.mock("@/server/actions/catalog.actions", () => ({
  toggleKitchenAcceptingOrdersAction: vi.fn(),
}));
vi.mock("@/server/actions/partner.actions", () => ({
  markSubscriptionMealDeliveredAction: vi.fn(),
}));

import { DailyPrepSheet } from "@/features/chef/daily-prep-sheet";
import { KitchenStatusCard } from "@/features/chef/kitchen-status-card";
import { PortalShell } from "@/features/navigation/portal-shell";
import { OrdersListContent } from "@/features/orders/orders-list-content";
import { SubscriptionsHubContent } from "@/features/subscriptions/subscriptions-hub-content";
import { SupportHubView } from "@/features/support/support-hub-view";

const origMatchMedia = window.matchMedia;

function setMobileSmViewport(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: matches && (query === "(max-width: 639px)" || query === "(max-width: 1023px)"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

afterEach(() => {
  cleanup();
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: origMatchMedia,
  });
  vi.clearAllMocks();
});

describe("Prompt 25-C Consumer Utility Tabs, Support Hub & Portal/Chef Fold", () => {
  it("hides duplicate mobile chrome on /orders & /subscriptions and collapses tiffin policy into <details> on < sm", async () => {
    setMobileSmViewport(true);
    const ordersRender = render(
      <main>
        <OrdersListContent
          orders={[
            {
              id: "ord-1",
              orderNumber: "ORD-2026-0001",
              status: "preparing",
              grandTotalPaise: 25000,
              createdAt: "2026-12-01T05:00:00.000Z",
              kitchenName: "Tiffin Ghar",
              kitchenSlug: "tiffin-ghar",
              items: [{ menuItemId: "m1", name: "Rajma Chawal", quantity: 1 }],
            },
          ]}
        />
      </main>
    );

    expect(screen.getByRole("heading", { level: 1, name: "Your orders" })).toHaveClass(
      "sr-only",
      "lg:not-sr-only"
    );
    expect(screen.getByRole("link", { name: "My Tiffins" }).closest("div")).toHaveClass(
      "hidden",
      "lg:flex"
    );
    expect(screen.getByText("Active Orders")).toBeInTheDocument();
    expect(await axe(ordersRender.container)).toHaveNoViolations();
    ordersRender.unmount();

    const subsRender = render(
      <main>
        <SubscriptionsHubContent
          subscriptions={[
            {
              id: "sub-1",
              subscriptionNumber: "SUB-2026-0001",
              status: "active",
              planName: "Weekly Lunch Plan",
              planType: "weekly_6d",
              mealSlot: "lunch",
              serviceDays: "everyday",
              kitchenName: "Tiffin Ghar",
              remainingCredits: 5,
              totalCredits: 7,
              skipsUsed: 0,
              maxSkips: 2,
              validUntil: "2026-12-10",
              totalPaise: 91000,
            },
          ]}
        />
      </main>
    );

    expect(screen.getByRole("heading", { level: 1, name: "My Tiffins" })).toHaveClass(
      "sr-only",
      "lg:not-sr-only"
    );
    expect(screen.getByRole("link", { name: "Browse kitchens" })).toHaveClass(
      "hidden",
      "lg:inline-flex"
    );
    const summary = screen.getByText("How skips & meal credits work");
    expect(summary.closest("details")).not.toHaveAttribute("open");
    fireEvent.click(summary);
    expect(summary.closest("details")).toHaveAttribute("open");
    expect(await axe(subsRender.container)).toHaveNoViolations();
  });

  it("places SupportHubView Direct Support Channels ahead of Frequently Asked Questions on mobile", async () => {
    const { container } = render(
      <main>
        <SupportHubView />
      </main>
    );

    const directHeading = screen.getByRole("heading", { name: "Direct Support Channels" });
    const faqHeading = screen.getByRole("heading", { name: "Frequently Asked Questions" });
    expect(
      directHeading.compareDocumentPosition(faqHeading) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders 52px PortalShell header, hides Prep Print on < sm, and keeps Chef actions at 48px", async () => {
    setMobileSmViewport(true);
    const { container } = render(
      <PortalShell
        portalTitle="Chef Portal"
        mobileRoleLabel="Chef"
        homeHref="/chef"
        navAriaLabel="Chef navigation"
        navItems={[{ id: "prep", label: "Daily Prep", href: "/chef/prep", iconKey: "prep" }]}
      >
        <KitchenStatusCard
          displayName="Meenakshi Rasoi"
          slug="meenakshi-rasoi"
          approvalStatus="approved"
          fssaiNumber="13326011000421"
          initialAcceptingOrders
          activeSchedulesCount={2}
          pendingPlacedOrdersCount={1}
        />
        <DailyPrepSheet
          initialData={{
            kitchenName: "Meenakshi Rasoi",
            serviceDate: "2026-12-02",
            todayIst: "2026-12-02",
            tomorrowIst: "2026-12-03",
            breakfast: {
              slot: "breakfast",
              kpis: { totalToCook: 0, tiffinSubscribers: 0, singlePreOrders: 0, skippedToday: 0 },
              aggregatedItems: [],
              subscriberMeals: [],
              singleOrders: [],
            },
            lunch: {
              slot: "lunch",
              kpis: { totalToCook: 2, tiffinSubscribers: 2, singlePreOrders: 0, skippedToday: 0 },
              aggregatedItems: [],
              subscriberMeals: [],
              singleOrders: [],
            },
            dinner: {
              slot: "dinner",
              kpis: { totalToCook: 0, tiffinSubscribers: 0, singlePreOrders: 0, skippedToday: 0 },
              aggregatedItems: [],
              subscriberMeals: [],
              singleOrders: [],
            },
          }}
        />
      </PortalShell>
    );

    expect(container.querySelector("header div.h-\\[52px\\]")).not.toBeNull();
    const signOutButtons = screen.getAllByRole("button", { name: "Sign out" });
    expect(signOutButtons[0]).toHaveClass("size-[var(--control-hit-size)]");
    expect(screen.getByRole("button", { name: "Print Prep Sheet" })).toHaveClass(
      "hidden",
      "sm:inline-flex"
    );
    expect(screen.getByRole("link", { name: "Open Daily Prep Sheet" })).toHaveClass(
      "hidden",
      "lg:inline-flex"
    );
    expect(screen.getByLabelText("Accepting orders").closest("div")).toHaveClass("min-h-[48px]");
    expect(await axe(container)).toHaveNoViolations();
  });
});
