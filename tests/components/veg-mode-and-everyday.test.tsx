// @vitest-environment jsdom
// tests/components/veg-mode-and-everyday.test.tsx
// Component & vitest-axe WCAG tests for Pure Veg Mode, 7-day everyday tiffins, skip caps, and 3-slot prep.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pushMock, refreshMock, toggleSkipMock, markDeliveredMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
  toggleSkipMock: vi.fn(),
  markDeliveredMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock("@/features/location/dynamic-pin-map", () => ({
  DynamicPinMap: ({ center }: { center: { lat: number; lng: number } }) => (
    <div data-testid="mock-pin-map">
      Pin {center.lat}, {center.lng}
    </div>
  ),
}));
vi.mock("@/server/actions/subscriptions.actions", () => ({
  createSubscriptionAction: vi.fn(),
  submitSubscriptionUtrAction: vi.fn(),
  toggleMealSkipAction: toggleSkipMock,
}));
vi.mock("@/server/actions/partner.actions", () => ({
  submitChefApplicationAction: vi.fn(),
  requestPartnerKycUploadUrlAction: vi.fn(),
  markSubscriptionMealDeliveredAction: markDeliveredMock,
}));

import { DailyPrepSheet } from "@/features/chef/daily-prep-sheet";
import { VegModeBanner } from "@/features/discovery/veg-mode-banner";
import { VegModeToggle } from "@/features/navigation/veg-mode-toggle";
import { PartnerKitchenStep } from "@/features/partner/partner-kitchen-step";
import { KitchenTiffinPlans } from "@/features/subscriptions/kitchen-tiffin-plans";
import { MealCalendarList } from "@/features/subscriptions/meal-calendar-list";
import { VEG_MODE_COOKIE_NAME, parseVegModeCookie, setVegMode } from "@/lib/preferences/veg-mode";

import {
  DEMO_LOCALITIES,
  FULL_WEEK_MENU,
  THREE_SLOT_PLANS,
  THREE_SLOT_PREP_VIEW,
} from "./helpers/veg-mode-fixtures";

describe("Pure Veg Mode, 7-day everyday menus & 3-slot chef tools", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    document.cookie = `${VEG_MODE_COOKIE_NAME}=; path=/; max-age=0`;
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it("toggles VegModeToggle across localStorage/cookie, shows auto-dismissing feedback toast, and dismisses VegModeBanner with 0 axe violations", async () => {
    expect(parseVegModeCookie("1")).toBe(true);
    expect(parseVegModeCookie("0")).toBe(false);
    expect(parseVegModeCookie(undefined)).toBe(false);

    vi.useFakeTimers();
    const { container: toggleContainer, unmount } = render(<VegModeToggle />);
    const toggle = screen.getByRole("switch", { name: "Veg Mode" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(toggle).toHaveTextContent("VEG");
    expect(screen.queryByTestId("veg-mode-feedback")).toBeNull();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(window.localStorage.getItem(VEG_MODE_COOKIE_NAME)).toBe("1");
    expect(document.cookie).toContain(`${VEG_MODE_COOKIE_NAME}=1`);
    expect(refreshMock).toHaveBeenCalledTimes(1);
    const toastOn = screen.getByRole("status");
    expect(toastOn).toHaveAttribute("aria-live", "polite");
    expect(toastOn).toHaveTextContent("Pure Veg Mode ON · Showing 100% vegetarian kitchens");

    // Rapid second toggle resets timer and flips feedback text cleanly.
    act(() => vi.advanceTimersByTime(1200));
    expect(screen.getByTestId("veg-mode-feedback")).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.getByRole("status")).toHaveTextContent("Veg Mode OFF · Showing all dishes");

    act(() => vi.advanceTimersByTime(1200));
    expect(screen.getByTestId("veg-mode-feedback")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(850));
    expect(screen.queryByTestId("veg-mode-feedback")).toBeNull();

    vi.useRealTimers();
    expect(await axe(toggleContainer)).toHaveNoViolations();
    unmount();

    setVegMode(true);
    const { container: bannerContainer } = render(<VegModeBanner initialVegMode />);
    expect(
      screen.getByText("Pure Veg Mode active — showing 100% vegetarian kitchens only")
    ).toBeInTheDocument();
    expect(await axe(bannerContainer)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
    expect(window.localStorage.getItem(VEG_MODE_COOKIE_NAME)).toBe("0");
    expect(screen.queryByTestId("veg-mode-banner")).not.toBeInTheDocument();
  });

  it("renders 7-day Mon-Sun menus, cadence badges, and Breakfast/Lunch/Dinner slot filters cleanly", async () => {
    const { container } = render(
      <KitchenTiffinPlans
        kitchenName="Tiffin Ghar Kitchen"
        kitchenSlug="tiffin-ghar-demo"
        plans={THREE_SLOT_PLANS}
        addresses={[]}
        isAuthenticated={true}
        defaultStartDate="2026-12-01"
        maxStartDate="2027-01-25"
      />
    );

    expect(screen.getAllByText("Everyday (Mon–Sun)").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Mon–Sat")).toBeInTheDocument();
    expect(screen.getAllByText("Sunday Special Paneer Masala").length).toBeGreaterThanOrEqual(1);
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: "Breakfast" }));
    expect(screen.getByText("Weekly Everyday Breakfast Tiffin")).toBeInTheDocument();
    expect(screen.queryByText("Mon-Sat Comfort Dinner Tiffin")).not.toBeInTheDocument();
  });

  it("shows remaining skip badge and disables Skip Meal when skip limit is reached", async () => {
    const { container } = render(
      <MealCalendarList
        subscriptionId="33333333-3333-4333-8333-333333333333"
        subscriptionStatus="active"
        serverNowIso="2026-11-30T06:00:00.000Z"
        skipsUsed={2}
        maxSkips={2}
        validUntil="2026-12-10"
        serviceDays="everyday"
        weeklyMenu={FULL_WEEK_MENU}
        mealDays={[
          {
            id: "day-sched",
            serviceDate: "2026-12-02",
            mealSlot: "lunch",
            status: "scheduled",
            cutoffAt: "2026-12-02T03:30:00.000Z",
            skippedAt: null,
          },
          {
            id: "day-skip",
            serviceDate: "2026-12-01",
            mealSlot: "lunch",
            status: "skipped",
            cutoffAt: "2026-12-01T03:30:00.000Z",
            skippedAt: "2026-11-30T05:00:00.000Z",
          },
        ]}
      />
    );

    expect(screen.getByTestId("skip-allowance-badge")).toHaveTextContent("0 of 2 skips remaining");
    expect(screen.getByRole("button", { name: "Skip Meal" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Restore Meal" })).toBeEnabled();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("switches DailyPrepSheet to Breakfast tab and toggles Pure Veg selector in PartnerKitchenStep", async () => {
    const { container: prepContainer } = render(
      <DailyPrepSheet initialData={THREE_SLOT_PREP_VIEW} />
    );
    const bfTab = screen.getByRole("tab", { name: "Breakfast (2)" });
    expect(screen.getByRole("tab", { name: "Lunch (1)" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Dinner (1)" })).toBeInTheDocument();
    fireEvent.mouseDown(bfTab, { button: 0 });
    fireEvent.click(bfTab);
    expect(screen.getByText("Kanda Poha Tray")).toBeInTheDocument();
    expect(await axe(prepContainer)).toHaveNoViolations();

    const onIsPureVegChange = vi.fn();
    const { container: partnerContainer } = render(
      <PartnerKitchenStep
        kitchenName="Sunita Rasoi"
        localityId="11111111-1111-4111-8111-111111111111"
        addressLine="42 Garden Enclave"
        latitude={28.6139}
        longitude={77.209}
        radiusKm="5"
        fssaiNumber="13326011000421"
        cuisineSummary="Homestyle vegetarian meals"
        isPureVeg={false}
        localities={DEMO_LOCALITIES}
        onKitchenNameChange={vi.fn()}
        onLocalityIdChange={vi.fn()}
        onAddressLineChange={vi.fn()}
        onCoordinatesChange={vi.fn()}
        onRadiusKmChange={vi.fn()}
        onFssaiChange={vi.fn()}
        onCuisineChange={vi.fn()}
        onIsPureVegChange={onIsPureVegChange}
      />
    );
    const pureVegRadio = screen.getByRole("radio", { name: "100% Pure Veg Kitchen" });
    expect(pureVegRadio).toHaveAttribute("aria-checked", "false");
    fireEvent.click(pureVegRadio);
    expect(onIsPureVegChange).toHaveBeenCalledWith(true);
    expect(await axe(partnerContainer)).toHaveNoViolations();
  });
});
