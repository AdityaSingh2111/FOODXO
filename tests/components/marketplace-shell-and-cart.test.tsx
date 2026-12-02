// @vitest-environment jsdom
// tests/components/marketplace-shell-and-cart.test.tsx
// Component interaction, live cart sync, free-delivery progress, and vitest-axe WCAG checks for Prompt 12-A / 17-A.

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
import {
  adjustSessionCartItemQuantity,
  clearSessionCart,
  syncSessionCart,
} from "@/lib/cart/session-cart";

import {
  KITCHEN_ID,
  LUNCH_ID,
  TEST_LOCALITIES,
  VEG_ID,
  buildSampleSchedules,
  installCartTestDomMocks,
} from "./helpers/storefront-cart-fixtures";

function renderStorefront(isMobile = false) {
  installCartTestDomMocks(isMobile);
  return render(
    <main>
      <h1>Annapurna Home Kitchen</h1>
      <ScheduleCartBuilder
        kitchenId={KITCHEN_ID}
        kitchenName="Annapurna Home Kitchen"
        isAcceptingOrders
        minOrderPaise={15000}
        freeDeliveryThresholdPaise={49900}
        schedules={buildSampleSchedules()}
      />
    </main>
  );
}

const getBtn = (name: string | RegExp) => screen.getByRole("button", { name });
const clickBtn = (name: string | RegExp) => fireEvent.click(getBtn(name));

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  installCartTestDomMocks(false);
  syncSessionCart(KITCHEN_ID, LUNCH_ID, {});
});

describe("Prompt 12-A / 17-A MarketplaceHeader & Dual Shell", () => {
  it("renders brandConfig, nav links, interactive Cart drawer trigger, locality switching, role menu, and passes axe", async () => {
    const onLocalityChangeMock = vi.fn();
    const { baseElement } = render(
      <MarketplaceHeader
        localities={TEST_LOCALITIES}
        activeLocalitySlug="indiranagar"
        onLocalityChange={onLocalityChangeMock}
        isAuthenticated
        userName="Meera Nair"
        userEmail="chef.admin@homefood.test"
        roles={["customer", "chef", "admin"]}
        cartCount={2}
        cartHref="/checkout?kitchenId=k1"
      />
    );
    for (const [label, href] of [
      [brandConfig.name, "/"],
      ["Home", "/"],
      ["Kitchens", "/kitchens"],
      ["Tiffins", "/subscriptions"],
      ["Orders", "/orders"],
    ] as const) {
      expect(screen.getByRole("link", { name: label })).toHaveAttribute("href", href);
    }
    expect(screen.queryByRole("link", { name: "Search" })).not.toBeInTheDocument();
    expect(screen.getByRole("search", { name: "Search dishes or kitchens" })).toBeInTheDocument();

    clickBtn("Cart (2 items)");
    expect(await screen.findByRole("link", { name: "Proceed to Checkout" })).toHaveAttribute(
      "href",
      "/checkout?kitchenId=k1"
    );
    fireEvent.keyDown(document, { key: "Escape" });

    const locationPill = screen.getByTestId("header-location-pill");
    expect(locationPill).toHaveTextContent("Indiranagar");
    fireEvent.click(locationPill);
    fireEvent.click(await screen.findByRole("button", { name: "Koramangala" }));
    expect(onLocalityChangeMock).toHaveBeenCalledWith("koramangala");
    expect(pushMock).toHaveBeenCalledWith("/kitchens?locality=koramangala");

    expect(screen.getByTestId("mobile-account-trigger")).toHaveTextContent("MN");

    const accountBtn = getBtn("Open account menu");
    expect(accountBtn).toHaveTextContent("MN");
    expect(accountBtn).toHaveTextContent("Meera");
    fireEvent.click(accountBtn);
    expect(screen.getByText("Meera Nair")).toBeInTheDocument();
    expect(screen.getByText("chef.admin@homefood.test")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Chef Portal" })).toHaveAttribute("href", "/chef");
    expect(screen.getByRole("link", { name: "Admin Portal" })).toHaveAttribute("href", "/admin");
    expect(await axe(baseElement)).toHaveNoViolations();
  });

  it("syncs live cart badge and GlobalCartDrawer dynamically from sessionStorage", async () => {
    const { baseElement } = render(
      <MarketplaceShell isAuthenticated={false} localities={TEST_LOCALITIES}>
        <h1>Discover Kitchens</h1>
      </MarketplaceShell>
    );
    expect(getBtn("Cart (empty)")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/auth/login");

    act(() =>
      syncSessionCart(
        KITCHEN_ID,
        LUNCH_ID,
        { [VEG_ID]: 3 },
        {
          kitchenName: "Annapurna Home Kitchen",
          kitchenSlug: "annapurna-demo",
          scheduleLabel: "Lunch",
          itemsById: {
            [VEG_ID]: {
              name: "Paneer Bhurji Thali",
              unitPricePaise: 22950,
              dietaryType: "veg",
              maxAllowed: 4,
            },
          },
        }
      )
    );
    clickBtn("Cart (3 items)");
    expect(await screen.findByRole("link", { name: "Proceed to Checkout" })).toHaveAttribute(
      "href",
      `/checkout?kitchenId=${KITCHEN_ID}&scheduleId=${LUNCH_ID}&items=${encodeURIComponent(`${VEG_ID}:3`)}`
    );
    expect(await axe(baseElement)).toHaveNoViolations();
  });
});

describe("Prompt 12-A / 17-A ScheduleCartBuilder Split-Pane & Free-Delivery Bag", () => {
  it("renders desktop split-pane, syncs with GlobalCartDrawer actions, filters slots, and passes axe", async () => {
    const { container } = renderStorefront(false);
    expect(screen.getByRole("heading", { name: "Order bag" })).toBeInTheDocument();
    const progressBar = screen.getByRole("progressbar");
    expect(progressBar).toHaveAttribute("aria-valuenow", "0");

    clickBtn("Add Paneer Bhurji Thali");
    clickBtn("Increase quantity for Paneer Bhurji Thali");
    expect(screen.getByText("Add ₹40 more for free delivery")).toBeInTheDocument();
    expect(progressBar).toHaveAttribute("aria-valuenow", "45900");
    expect(screen.getByText("₹459")).toBeInTheDocument();

    clickBtn("Add one more Paneer Bhurji Thali in bag");
    expect(screen.getByText("Unlocked! Free delivery on this order")).toBeInTheDocument();
    expect(progressBar).toHaveAttribute("aria-valuenow", "49900");

    clickBtn("Remove one Paneer Bhurji Thali from bag");
    expect(screen.getByText("Add ₹40 more for free delivery")).toBeInTheDocument();

    act(() => adjustSessionCartItemQuantity(VEG_ID, -1));
    expect(screen.getByText("1 item selected")).toBeInTheDocument();
    act(() => clearSessionCart());
    expect(screen.getByText("Your bag is empty")).toBeInTheDocument();

    expect(screen.getByRole("tab", { name: "All Meals" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^All$/i })).toBeNull();

    clickBtn("Veg");
    expect(getBtn("Veg")).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Anda Curry Bowl")).not.toBeInTheDocument();
    clickBtn("Egg");
    expect(getBtn("Egg")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Anda Curry Bowl")).toBeInTheDocument();
    clickBtn("Veg");
    clickBtn("Egg");
    expect(getBtn("Veg")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Paneer Bhurji Thali")).toBeInTheDocument();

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
    clickBtn("Add Paneer Bhurji Thali");
    const bar = screen.getByRole("region", { name: "Mobile order bag bar" });
    expect(bar).toHaveTextContent("1 item ·");
    expect(bar).toHaveTextContent("Add ₹269.50 more for free delivery");
    clickBtn("View Bag");
    expect(await screen.findByText("Annapurna Home Kitchen bag")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Proceed to checkout" })).toHaveAttribute(
      "href",
      expect.stringContaining(`/checkout?kitchenId=${KITCHEN_ID}&scheduleId=${LUNCH_ID}`)
    );
    expect(await axe(baseElement)).toHaveNoViolations();
  });
});
