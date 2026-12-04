// @vitest-environment jsdom
// tests/components/subscriptions-ui.test.tsx
// Component rendering, interaction, cut-off locking, and vitest-axe WCAG checks for tiffin subscriptions.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pushMock, refreshMock, createSubMock, submitUtrMock, toggleSkipMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
  createSubMock: vi.fn(),
  submitUtrMock: vi.fn(),
  toggleSkipMock: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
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
vi.mock("@/server/actions/subscriptions.actions", () => ({
  createSubscriptionAction: createSubMock,
  submitSubscriptionUtrAction: submitUtrMock,
  toggleMealSkipAction: toggleSkipMock,
}));

import { KitchenTiffinPlans } from "@/features/subscriptions/kitchen-tiffin-plans";
import { MealCalendarList } from "@/features/subscriptions/meal-calendar-list";
import { SubscriptionUpiPanel } from "@/features/subscriptions/subscription-upi-panel";

import type {
  CustomerAddressOption,
  SubscriptionMealDayView,
  TiffinPlanCardItem,
} from "@/features/subscriptions/types";

const SAMPLE_WEEKLY_MENU = {
  mon: "Rajma Chawal & Raita",
  tue: "Kadhi Pakora & Rice",
  wed: "Dal Makhani & Phulkas",
  thu: "Chole Masala & Rice",
  fri: "Palak Paneer Thali",
  sat: "Veg Biryani & Salan",
};

const SAMPLE_PLANS: readonly TiffinPlanCardItem[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    kitchenId: "22222222-2222-4222-8222-222222222222",
    name: "3-Day Trial Lunch Tiffin",
    planType: "trial_3d",
    mealSlot: "lunch",
    dietaryType: "veg",
    mealCredits: 3,
    pricePaise: 42000,
    cutoffTimeIst: "09:00:00",
    weeklyMenu: SAMPLE_WEEKLY_MENU,
  },
];

const SAMPLE_ADDRESSES: readonly CustomerAddressOption[] = [
  {
    id: "33333333-3333-4333-8333-333333333333",
    label: "Home",
    line1: "42B Crescent Lane",
    pincode: "110016",
    isDefault: true,
  },
];

describe("Prompt 15-B Tiffin Subscription UI & Accessibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders tiffin plans + Mon-Sat menu, submits subscribe modal, and passes axe", async () => {
    createSubMock.mockResolvedValue({
      ok: true,
      data: {
        subscription_id: "44444444-4444-4444-8444-444444444444",
        subscription_number: "SUB-20261130-0001",
        status: "awaiting_payment",
        total_paise: 42000,
      },
    });

    const { baseElement } = render(
      <KitchenTiffinPlans
        kitchenName="Tiffin Ghar Kitchen"
        kitchenSlug="tiffin-ghar-demo"
        plans={SAMPLE_PLANS}
        addresses={SAMPLE_ADDRESSES}
        isAuthenticated
        defaultStartDate="2026-12-01"
        maxStartDate="2027-01-30"
      />
    );

    expect(screen.getByText("3-Day Trial Lunch Tiffin")).toBeTruthy();
    expect(screen.getAllByText("Rajma Chawal & Raita").length).toBeGreaterThanOrEqual(1);
    expect(await axe(baseElement)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: /Subscribe/i }));
    const continueBtn = await screen.findByRole("button", { name: "Continue to UPI Payment" });
    expect(await axe(baseElement)).toHaveNoViolations();

    await act(async () => {
      fireEvent.click(continueBtn);
    });

    await waitFor(() => {
      expect(createSubMock).toHaveBeenCalledWith(
        expect.objectContaining({
          planId: SAMPLE_PLANS[0]?.id,
          addressId: SAMPLE_ADDRESSES[0]?.id,
          startDate: "2026-12-01",
          idempotencyKey: expect.stringMatching(/^.{8,128}$/) as unknown as string,
        })
      );
      expect(pushMock).toHaveBeenCalledWith("/subscriptions/44444444-4444-4444-8444-444444444444");
    });
  }, 15000);

  it("submits valid 12-digit UTR in SubscriptionUpiPanel and passes axe", async () => {
    submitUtrMock.mockResolvedValue({
      ok: true,
      data: {
        subscription_id: "44444444-4444-4444-8444-444444444444",
        subscription_number: "SUB-20261130-0001",
        status: "payment_submitted",
        upi_utr: "412398765432",
      },
    });

    const { container } = render(
      <SubscriptionUpiPanel
        subscriptionId="44444444-4444-4444-8444-444444444444"
        subscriptionNumber="SUB-20261130-0001"
        status="awaiting_payment"
        amountPaise={42000}
        merchantVpa="merchant@okicici"
        merchantPayeeName="Demo Tiffins"
        submittedUtr={null}
        adminNote={null}
      />
    );

    expect(await axe(container)).toHaveNoViolations();

    fireEvent.change(screen.getByLabelText("Enter 12-digit UPI UTR number"), {
      target: { value: "412398765432" },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Submit 12-Digit UTR" }));
    });

    await waitFor(() => {
      expect(submitUtrMock).toHaveBeenCalledWith(
        expect.objectContaining({
          subscriptionId: "44444444-4444-4444-8444-444444444444",
          utr: "412398765432",
          idempotencyKey: expect.stringMatching(/^.{8,128}$/) as unknown as string,
        })
      );
      expect(refreshMock).toHaveBeenCalled();
    });
  }, 15000);

  it("enforces cut-off UI lock, triggers Skip Meal action, and passes axe", async () => {
    toggleSkipMock.mockResolvedValue({
      ok: true,
      data: {
        meal_day_id: "55555555-5555-4555-8555-555555555551",
        new_status: "skipped",
        rollover_service_date: "2026-12-05",
      },
    });

    const mealDays: readonly SubscriptionMealDayView[] = [
      {
        id: "55555555-5555-4555-8555-555555555551",
        serviceDate: "2026-12-02",
        mealSlot: "lunch",
        status: "scheduled",
        cutoffAt: "2026-12-02T03:30:00.000Z",
        skippedAt: null,
      },
      {
        id: "55555555-5555-4555-8555-555555555552",
        serviceDate: "2026-11-30",
        mealSlot: "lunch",
        status: "scheduled",
        cutoffAt: "2026-11-30T03:30:00.000Z",
        skippedAt: null,
      },
    ];

    const { container } = render(
      <MealCalendarList
        subscriptionId="44444444-4444-4444-8444-444444444444"
        subscriptionStatus="active"
        weeklyMenu={SAMPLE_WEEKLY_MENU}
        serverNowIso="2026-12-01T00:00:00.000Z"
        mealDays={mealDays}
      />
    );

    expect(await axe(container)).toHaveNoViolations();
    expect(screen.getByText("Cut-off passed")).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Skip Meal" }));
    });

    await waitFor(() => {
      expect(toggleSkipMock).toHaveBeenCalledWith(
        { mealDayId: "55555555-5555-4555-8555-555555555551" },
        "44444444-4444-4444-8444-444444444444"
      );
      expect(refreshMock).toHaveBeenCalled();
    });
  }, 15000);
});
