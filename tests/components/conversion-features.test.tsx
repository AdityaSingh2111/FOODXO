// @vitest-environment jsdom
// tests/components/conversion-features.test.tsx
// Component interaction and vitest-axe accessibility suite for Prompt 13-B conversion features.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pushMock, pathnameRef } = vi.hoisted(() => ({
  pushMock: vi.fn(),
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
    refresh: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

vi.mock("@/server/actions/auth.actions", () => ({ signOutAction: vi.fn() }));

import { brandConfig } from "@/config/brand";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { ScheduleCartBuilder } from "@/features/discovery/schedule-cart-builder";
import { ShareKitchenButton } from "@/features/discovery/share-kitchen-button";
import { SlotCountdownBadge } from "@/features/discovery/slot-countdown-badge";
import { ActiveOrderPill } from "@/features/orders/active-order-pill";
import { ReorderButton } from "@/features/orders/reorder-button";
import { consumeReorderIntent, saveReorderIntent } from "@/lib/cart/session-cart";

function installDomMocks(): void {
  const noop = vi.fn();
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: noop,
      removeListener: noop,
      addEventListener: noop,
      removeEventListener: noop,
      dispatchEvent: vi.fn(() => true),
    })),
  });
  Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
  Element.prototype.scrollIntoView = noop;
  HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
  HTMLElement.prototype.releasePointerCapture = noop;
}

describe("Prompt 13-B high-conversion consumer features", () => {
  beforeEach(() => {
    installDomMocks();
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/");
    pathnameRef.current = "/";
    pushMock.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("persists reorder intent on click and auto-populates available portions on ?reorder=1", async () => {
    const items = [{ menuItemId: "dish-1", name: "Rajma Chawal Comfort Bowl", quantity: 5 }];

    const firstRender = render(<ReorderButton kitchenSlug="tiffin-ghar-demo" items={items} />);
    expect(await axe(firstRender.container)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: "Order Again" }));
    expect(pushMock).toHaveBeenCalledWith("/kitchens/tiffin-ghar-demo?reorder=1");

    const saved = consumeReorderIntent("tiffin-ghar-demo");
    expect(saved?.items).toEqual(items);

    saveReorderIntent({ kitchenSlug: "tiffin-ghar-demo", items, createdAt: Date.now() });
    window.history.replaceState(null, "", "/kitchens/tiffin-ghar-demo?reorder=1");

    cleanup();
    const storefrontRender = render(
      <ScheduleCartBuilder
        kitchenId="11111111-1111-4111-8111-111111111111"
        kitchenSlug="tiffin-ghar-demo"
        kitchenName="Tiffin Ghar Kitchen"
        isAcceptingOrders
        minOrderPaise={10000}
        schedules={[
          {
            id: "22222222-2222-4222-8222-222222222222",
            serviceDate: "2026-12-10",
            mealSlot: "lunch",
            orderCutoffAt: new Date(Date.now() + 7_200_000).toISOString(),
            deliveryWindowStart: new Date(Date.now() + 10_800_000).toISOString(),
            deliveryWindowEnd: new Date(Date.now() + 14_400_000).toISOString(),
            items: [
              {
                menuScheduleItemId: "33333333-3333-4333-8333-333333333333",
                menuItemId: "dish-1",
                name: "Rajma Chawal Comfort Bowl",
                description: "Slow-simmered rajma.",
                portionDescription: "450g",
                dietaryType: "veg",
                allergenTags: [],
                unitPricePaise: 14000,
                packagingFeePaise: 1000,
                remainingPortions: 3,
                maxPerOrder: 4,
              },
            ],
          },
        ]}
      />
    );

    // Clamped from requested 5 down to live remainingPortions (3)
    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Proceed to checkout" })).toHaveAttribute(
        "href",
        expect.stringContaining("33333333-3333-4333-8333-333333333333%3A3")
      );
    });
    expect(consumeReorderIntent("tiffin-ghar-demo")).toBeNull();
    expect(await axe(storefrontRender.container)).toHaveNoViolations();
  });

  it("renders floating ActiveOrderPill safely, hides on excluded routes, and persists dismiss", async () => {
    const order = {
      id: "ord-123",
      orderNumber: "ORD-2026-0099",
      status: "preparing" as const,
      kitchenName: "Tiffin Ghar Kitchen",
      totalPaise: 29000,
    };

    const { container, rerender } = render(<ActiveOrderPill order={order} />);
    expect(screen.getByRole("complementary", { name: "Active order tracker" })).toBeVisible();
    expect(screen.getByText("Chef is cooking fresh")).toBeVisible();
    expect(screen.getByRole("link", { name: "Track" })).toHaveAttribute("href", "/orders/ord-123");
    expect(await axe(container)).toHaveNoViolations();

    for (const hiddenRoute of [
      "/orders",
      "/orders/ord-123",
      "/subscriptions/sub-123",
      "/checkout",
      "/kitchens/tiffin-ghar-demo",
      "/partner/apply",
      "/addresses",
    ]) {
      pathnameRef.current = hiddenRoute;
      rerender(<ActiveOrderPill order={order} />);
      expect(screen.queryByRole("complementary", { name: "Active order tracker" })).toBeNull();
    }

    pathnameRef.current = "/kitchens";
    rerender(<ActiveOrderPill order={order} />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss active order tracker" }));
    expect(screen.queryByRole("complementary", { name: "Active order tracker" })).toBeNull();
  });

  it("formats live SlotCountdownBadge thresholds accurately and mounts cleanly on KitchenCard", async () => {
    const baseNow = Date.parse("2026-12-01T10:00:00.000Z");
    const nowIso = new Date(baseNow).toISOString();

    const c1 = new Date(baseNow + 42 * 60_000).toISOString();
    const c2 = new Date(baseNow + 195 * 60_000).toISOString();
    const c3 = new Date(baseNow + 9 * 3600_000).toISOString();
    const c4 = new Date(baseNow - 60_000).toISOString();

    const { container } = render(
      <div>
        <SlotCountdownBadge mealSlot="lunch" cutoffAt={c1} nowIso={nowIso} />
        <SlotCountdownBadge mealSlot="dinner" cutoffAt={c2} nowIso={nowIso} />
        <SlotCountdownBadge mealSlot="lunch" cutoffAt={c3} nowIso={nowIso} />
        <SlotCountdownBadge mealSlot="dinner" cutoffAt={c4} nowIso={nowIso} />
        <KitchenCard
          kitchen={{
            id: "kit-1",
            slug: "tiffin-ghar-demo",
            displayName: "Tiffin Ghar Kitchen",
            description: "Fresh daily homestyle meals.",
            isAcceptingOrders: true,
            fssaiNumber: "13326011000421",
            localityName: "Central Sector Demo",
            nextSlotLabel: "breakfast",
            nextCutoffAt: new Date(Date.now() + 25 * 60_000).toISOString(),
          }}
        />
      </div>
    );

    expect(screen.getByText("Lunch closes in 42m")).toBeVisible();
    expect(screen.getByText("Breakfast closes in 25m")).toBeVisible();
    expect(screen.getByText("Dinner closes in 3h 15m")).toBeVisible();
    expect(screen.getByText("Open for Lunch")).toBeVisible();
    expect(screen.getByText("Closed")).toBeVisible();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("invokes navigator.share when present and falls back to WhatsApp + Copy Link", async () => {
    const shareSpy = vi.fn<(data?: ShareData) => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, "share", { configurable: true, value: shareSpy });
    const { container, rerender } = render(
      <ShareKitchenButton kitchenName="Tiffin Ghar Kitchen" kitchenSlug="tiffin-ghar-demo" />
    );
    fireEvent.click(screen.getByRole("button", { name: "Share Tiffin Ghar Kitchen" }));
    await waitFor(() => expect(shareSpy).toHaveBeenCalledTimes(1));
    expect(shareSpy.mock.calls[0]?.[0]?.text).toContain(brandConfig.shortName);
    expect(await axe(container)).toHaveNoViolations();

    Object.defineProperty(window.navigator, "share", { configurable: true, value: undefined });
    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: { writeText: writeTextSpy },
    });
    rerender(
      <ShareKitchenButton kitchenName="Tiffin Ghar Kitchen" kitchenSlug="tiffin-ghar-demo" />
    );
    fireEvent.click(screen.getByRole("button", { name: "Share Tiffin Ghar Kitchen" }));
    const whatsappLink = await screen.findByRole("link", { name: "Share on WhatsApp" });
    expect(whatsappLink).toHaveAttribute(
      "href",
      expect.stringContaining(encodeURIComponent(brandConfig.shortName))
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy Link" }));
    await waitFor(() => expect(writeTextSpy).toHaveBeenCalledTimes(1));
    expect(await axe(document.body)).toHaveNoViolations();
  });
});
