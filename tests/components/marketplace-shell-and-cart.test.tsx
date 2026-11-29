// @vitest-environment jsdom
// tests/components/marketplace-shell-and-cart.test.tsx
// Component interaction, live cart sync, free-delivery progress, and vitest-axe WCAG checks for Prompt 12-A.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const pushMock = vi.hoisted(() => vi.fn());

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/kitchens",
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
import { ScheduleCartBuilder } from "@/features/discovery/schedule-cart-builder";
import { MarketplaceHeader } from "@/features/navigation/marketplace-header";
import { MarketplaceShell } from "@/features/navigation/marketplace-shell";
import { syncSessionCart } from "@/lib/cart/session-cart";

import type { ScheduleMenuItemView } from "@/features/discovery/schedule-dish-card";
import type { DietaryType } from "@/lib/validation/catalog.schema";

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
  Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
  Element.prototype.scrollIntoView = noop;
  HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
  HTMLElement.prototype.releasePointerCapture = noop;
}

const [KITCHEN_ID, LUNCH_ID, DINNER_ID, VEG_ID, EGG_ID, DINNER_ITEM_ID] = [
  "11111111-1111-4111-8111-111111111111",
  "22222222-2222-4222-8222-222222222222",
  "22222222-2222-4222-8222-222222222288",
  "33333333-3333-4333-8333-333333333333",
  "33333333-3333-4333-8333-333333333344",
  "33333333-3333-4333-8333-333333333355",
] as const;
const LOCALITIES = [
  { id: "loc-1", slug: "indiranagar", name: "Indiranagar" },
  { id: "loc-2", slug: "koramangala", name: "Koramangala" },
] as const;

const item = (
  menuScheduleItemId: string,
  name: string,
  unitPricePaise: number,
  dietaryType: DietaryType
): ScheduleMenuItemView => ({
  menuScheduleItemId,
  name,
  description: "Small-batch home dish",
  portionDescription: "450g",
  dietaryType,
  allergenTags: [],
  unitPricePaise,
  packagingFeePaise: 1500,
  remainingPortions: 6,
  maxPerOrder: 4,
});

function renderStorefront(isMobile = false) {
  installDomMocks(isMobile);
  const cutoff = new Date(Date.now() + 7_200_000).toISOString();
  const win = new Date(Date.now() + 10_800_000).toISOString();
  const base = {
    serviceDate: "2026-11-30",
    orderCutoffAt: cutoff,
    deliveryWindowStart: win,
    deliveryWindowEnd: win,
  };
  return render(
    <main>
      <h1>Annapurna Home Kitchen</h1>
      <ScheduleCartBuilder
        kitchenId={KITCHEN_ID}
        kitchenName="Annapurna Home Kitchen"
        isAcceptingOrders
        minOrderPaise={15000}
        freeDeliveryThresholdPaise={49900}
        schedules={[
          {
            ...base,
            id: LUNCH_ID,
            mealSlot: "lunch",
            items: [
              item(VEG_ID, "Paneer Bhurji Thali", 22950, "veg"),
              item(EGG_ID, "Anda Curry Bowl", 18000, "egg"),
            ],
          },
          {
            ...base,
            id: DINNER_ID,
            mealSlot: "dinner",
            items: [item(DINNER_ITEM_ID, "Khichdi Kadhi Bowl", 16000, "veg")],
          },
        ]}
      />
    </main>
  );
}

const getBtn = (name: string | RegExp) => screen.getByRole("button", { name });
const clickBtn = (name: string | RegExp) => fireEvent.click(getBtn(name));

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  installDomMocks(false);
  syncSessionCart(KITCHEN_ID, LUNCH_ID, {});
});

describe("Prompt 12-A MarketplaceHeader & Dual Shell", () => {
  it("renders brandConfig, nav links, cart badge, locality switching, role menu, and passes axe", async () => {
    const onLocalityChangeMock = vi.fn();
    const { container } = render(
      <MarketplaceHeader
        localities={LOCALITIES}
        activeLocalitySlug="indiranagar"
        onLocalityChange={onLocalityChangeMock}
        isAuthenticated
        userEmail="chef.admin@homefood.test"
        roles={["customer", "chef", "admin"]}
        cartCount={2}
        cartHref="/checkout?kitchenId=k1"
      />
    );
    for (const [label, href] of [
      [brandConfig.name, "/"],
      ["Explore", "/"],
      ["Kitchens", "/kitchens"],
      ["Orders", "/orders"],
      ["Cart (2 items)", "/checkout?kitchenId=k1"],
    ] as const) {
      expect(screen.getByRole("link", { name: label })).toHaveAttribute("href", href);
    }

    const combobox = screen.getByRole("combobox", { name: "Select locality" });
    expect(combobox).toHaveTextContent("Indiranagar");
    fireEvent.keyDown(combobox, { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "Koramangala" }));
    expect(onLocalityChangeMock).toHaveBeenCalledWith("koramangala");
    expect(pushMock).toHaveBeenCalledWith("/kitchens?locality=koramangala");

    clickBtn("Open account menu");
    expect(screen.getByText("chef.admin@homefood.test")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Chef Portal" })).toHaveAttribute("href", "/chef");
    expect(screen.getByRole("link", { name: "Admin Portal" })).toHaveAttribute("href", "/admin");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("syncs live cart badge dynamically from sessionStorage and renders topbar shell", async () => {
    const { container } = render(
      <MarketplaceShell isAuthenticated={false} localities={LOCALITIES}>
        <h1>Discover Kitchens</h1>
      </MarketplaceShell>
    );
    expect(screen.getByRole("link", { name: "Cart (empty)" })).toHaveAttribute("href", "/kitchens");
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/auth/login");

    act(() => syncSessionCart(KITCHEN_ID, LUNCH_ID, { [VEG_ID]: 3 }));
    expect(screen.getByRole("link", { name: "Cart (3 items)" })).toHaveAttribute(
      "href",
      `/checkout?kitchenId=${KITCHEN_ID}&scheduleId=${LUNCH_ID}&items=${encodeURIComponent(`${VEG_ID}:3`)}`
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("Prompt 12-A ScheduleCartBuilder Split-Pane & Free-Delivery Bag", () => {
  it("renders desktop split-pane, filters by dietary & slot tabs, updates free-delivery progress, and passes axe", async () => {
    const { container } = renderStorefront(false);
    expect(screen.getByRole("heading", { name: "Order bag" })).toBeInTheDocument();
    const progressBar = screen.getByRole("progressbar");
    expect(progressBar).toHaveAttribute("aria-valuenow", "0");

    clickBtn("Increase quantity for Paneer Bhurji Thali");
    clickBtn("Increase quantity for Paneer Bhurji Thali");
    expect(screen.getByText("Add ₹40 more for free delivery")).toBeInTheDocument();
    expect(progressBar).toHaveAttribute("aria-valuenow", "45900");
    expect(screen.getByText("₹459")).toBeInTheDocument();

    clickBtn("Add one more Paneer Bhurji Thali in bag");
    expect(screen.getByText("Unlocked! Free delivery on this order")).toBeInTheDocument();
    expect(progressBar).toHaveAttribute("aria-valuenow", "49900");

    clickBtn("Remove one Paneer Bhurji Thali from bag");
    expect(screen.getByText("Add ₹40 more for free delivery")).toBeInTheDocument();

    clickBtn("Pure Veg");
    expect(screen.queryByText("Anda Curry Bowl")).not.toBeInTheDocument();
    clickBtn("Egg");
    expect(screen.getByText("Anda Curry Bowl")).toBeInTheDocument();
    clickBtn("All");

    const dinnerTab = screen.getByRole("tab", { name: /dinner/i });
    fireEvent.mouseDown(dinnerTab, { button: 0 });
    fireEvent.click(dinnerTab);
    expect(screen.getByText("Khichdi Kadhi Bowl")).toBeInTheDocument();
    expect(screen.queryByText("Anda Curry Bowl")).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders floating mobile bottom bar (<1024px) opening drawer and passes axe", async () => {
    const { baseElement } = renderStorefront(true);
    expect(screen.queryByRole("heading", { name: "Order bag" })).not.toBeInTheDocument();
    clickBtn("Increase quantity for Paneer Bhurji Thali");
    const bar = screen.getByRole("region", { name: "Mobile order bag bar" });
    expect(bar).toHaveTextContent("1 item selected");
    expect(bar).toHaveTextContent("Add ₹269.50 more for free delivery");
    clickBtn("View bag");
    expect(await screen.findByText("Annapurna Home Kitchen bag")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Proceed to checkout" })).toHaveAttribute(
      "href",
      expect.stringContaining(`/checkout?kitchenId=${KITCHEN_ID}&scheduleId=${LUNCH_ID}`)
    );
    expect(await axe(baseElement)).toHaveNoViolations();
  });
});
