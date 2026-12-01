// @vitest-environment jsdom
// tests/components/partner-and-prep.test.tsx
// Component tests and vitest-axe WCAG audits for ChefOnboardingWizard, KycStatusTracker, and DailyPrepSheet.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { pushMock, refreshMock, submitAppMock, requestUploadMock, markDeliveredMock } = vi.hoisted(
  () => ({
    pushMock: vi.fn(),
    refreshMock: vi.fn(),
    submitAppMock: vi.fn(),
    requestUploadMock: vi.fn(),
    markDeliveredMock: vi.fn(),
  })
);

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
vi.mock("@/features/location/dynamic-pin-map", () => ({
  DynamicPinMap: ({
    center,
  }: {
    center: { lat: number; lng: number };
    onCoordinatesChange: (coords: { lat: number; lng: number }) => void;
  }) => (
    <div data-testid="mock-pin-map">
      Pin {center.lat}, {center.lng}
    </div>
  ),
}));
vi.mock("@/server/actions/partner.actions", () => ({
  submitChefApplicationAction: submitAppMock,
  requestPartnerKycUploadUrlAction: requestUploadMock,
  markSubscriptionMealDeliveredAction: markDeliveredMock,
}));

import { DailyPrepSheet } from "@/features/chef/daily-prep-sheet";
import { ChefOnboardingWizard } from "@/features/partner/chef-onboarding-wizard";
import { KycStatusTracker } from "@/features/partner/kyc-status-tracker";
import { PartnerApplyClient } from "@/features/partner/partner-apply-client";
import { EMPTY_GUIDELINES_CHECKLIST } from "@/features/partner/types";

import type { DailyPrepSheetView } from "@/features/chef/daily-prep-sheet";
import type { ChefApplicationView } from "@/features/partner/types";

const BASE_APP: ChefApplicationView = {
  id: "app-1",
  kitchenName: "Sunita Rasoi",
  localityId: "11111111-1111-4111-8111-111111111111",
  localityName: "Central Sector Demo",
  addressLine: "42 Garden Enclave",
  latitude: 28.6139,
  longitude: 77.209,
  deliveryRadiusKm: 5,
  fssaiNumber: "13326011000421",
  cuisineSummary: "Home-cooked vegetarian tiffins and dal",
  isPureVeg: true,
  guidelinesChecklist: EMPTY_GUIDELINES_CHECKLIST,
  kycDocKeys: {},
  status: "submitted",
  adminNote: null,
  createdKitchenId: null,
  updatedAt: "2026-11-30T00:00:00.000Z",
};

const SAMPLE_PREP: DailyPrepSheetView = {
  kitchenName: "Tiffin Ghar Kitchen",
  serviceDate: "2026-11-30",
  todayIst: "2026-11-30",
  tomorrowIst: "2026-12-01",
  breakfast: {
    slot: "breakfast",
    kpis: { totalToCook: 0, tiffinSubscribers: 0, singlePreOrders: 0, skippedToday: 0 },
    aggregatedItems: [],
    subscriberMeals: [],
    singleOrders: [],
  },
  lunch: {
    slot: "lunch",
    kpis: { totalToCook: 3, tiffinSubscribers: 2, singlePreOrders: 1, skippedToday: 1 },
    aggregatedItems: [
      { key: "tiffin:weekly", kind: "tiffin", label: "Weekly 6-Meal Lunch Tiffin", quantity: 2 },
    ],
    subscriberMeals: [
      {
        mealDayId: "meal-1",
        subscriptionNumber: "SUB-DEMO-TODAY-001",
        planName: "Weekly 6-Meal Lunch Tiffin",
        dietaryType: "veg",
        mealSlot: "lunch",
        status: "scheduled",
        customerName: "Aarav Customer",
        areaLabel: "Home — 12B Enclave (110016)",
        canMarkDelivered: true,
      },
      {
        mealDayId: "meal-2",
        subscriptionNumber: "SUB-DEMO-TODAY-SKIP-001",
        planName: "Weekly 6-Meal Lunch Tiffin",
        dietaryType: "veg",
        mealSlot: "lunch",
        status: "skipped",
        customerName: "Aarav Customer",
        areaLabel: "Home — 12B Enclave (110016)",
        canMarkDelivered: false,
      },
    ],
    singleOrders: [],
  },
  dinner: {
    slot: "dinner",
    kpis: { totalToCook: 0, tiffinSubscribers: 0, singlePreOrders: 0, skippedToday: 0 },
    aggregatedItems: [],
    subscriberMeals: [],
    singleOrders: [],
  },
};

describe("Prompt 15-C Partner Onboarding & Daily Prep UI + Accessibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("enforces mandatory guidelines sign-off in ChefOnboardingWizard, submits app, and passes axe", async () => {
    submitAppMock.mockResolvedValue({
      ok: true,
      data: { application_id: "app-1", status: "submitted" },
    });
    const onSubmitted = vi.fn();

    const { container } = render(
      <ChefOnboardingWizard
        initialApplication={null}
        localities={[
          {
            id: "11111111-1111-4111-8111-111111111111",
            name: "Central Sector Demo",
            city: "New Delhi",
            slug: "central-sector-demo",
          },
        ]}
        onSubmitted={onSubmitted}
      />
    );

    expect(await axe(container)).toHaveNoViolations();

    fireEvent.change(screen.getByLabelText("Kitchen name"), { target: { value: "Sunita Rasoi" } });
    fireEvent.change(screen.getByLabelText("14-digit FSSAI registration number"), {
      target: { value: "13326011000421" },
    });
    fireEvent.change(screen.getByLabelText("Kitchen street address"), {
      target: { value: "42 Garden Enclave" },
    });
    fireEvent.change(screen.getByLabelText("Specialty cuisine & daily menu summary"), {
      target: { value: "Homestyle tiffins and dal" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue to Guidelines" }));

    const nextToKyc = screen.getByRole("button", { name: "Continue to KYC Upload" });
    expect(nextToKyc).toBeDisabled();
    for (const box of screen.getAllByRole("checkbox")) {
      fireEvent.click(box);
    }
    expect(nextToKyc).toBeEnabled();
    expect(await axe(container)).toHaveNoViolations();
    fireEvent.click(nextToKyc);

    fireEvent.click(screen.getByRole("button", { name: "Review Application" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Submit Application" }));
    });

    await waitFor(() => {
      expect(submitAppMock).toHaveBeenCalledTimes(1);
      expect(onSubmitted).toHaveBeenCalledTimes(1);
    });
  }, 15000);

  it("renders KycStatusTracker across submitted, changes_requested, and approved states with 0 axe violations", async () => {
    const onEdit = vi.fn();
    const { container, rerender } = render(
      <KycStatusTracker application={BASE_APP} onEditResubmit={onEdit} />
    );
    expect(screen.getByText("Submitted · Under review")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    rerender(
      <KycStatusTracker
        application={{ ...BASE_APP, status: "changes_requested", adminNote: "Upload clearer ID" }}
        onEditResubmit={onEdit}
      />
    );
    expect(screen.getByText("Upload clearer ID")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit & Resubmit" }));
    expect(onEdit).toHaveBeenCalledTimes(1);

    rerender(
      <KycStatusTracker
        application={{ ...BASE_APP, status: "approved", createdKitchenId: "k-1" }}
        onEditResubmit={onEdit}
      />
    );
    expect(screen.getByRole("link", { name: "Open Chef Portal" })).toHaveAttribute("href", "/chef");
    expect(await axe(container)).toHaveNoViolations();

    rerender(
      <KycStatusTracker
        application={{
          ...BASE_APP,
          status: "rejected",
          adminNote: "Invalid FSSAI document",
        }}
        onEditResubmit={onEdit}
      />
    );
    expect(screen.getByText("Application rejected")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit & Resubmit" })).toBeNull();
    expect(screen.getByRole("link", { name: "Contact Support" })).toHaveAttribute(
      "href",
      "/support"
    );
    expect(await axe(container)).toHaveNoViolations();
  }, 15000);

  it("blocks PartnerApplyClient onboarding wizard when account already manages a kitchen", async () => {
    const { container } = render(
      <main>
        <h1>Partner Application</h1>
        <h2>Kitchen status</h2>
        <PartnerApplyClient
          application={null}
          existingKitchen={{
            id: "k-1",
            displayName: "Tiffin Ghar Kitchen",
            status: "approved",
          }}
          localities={[
            {
              id: "11111111-1111-4111-8111-111111111111",
              name: "Central Sector Demo",
              city: "New Delhi",
              slug: "central-sector-demo",
            },
          ]}
        />
      </main>
    );

    expect(screen.getByText("Tiffin Ghar Kitchen")).toBeVisible();
    expect(screen.queryByText("Home Chef Onboarding Application")).toBeNull();
    expect(screen.getByRole("link", { name: "Open Chef Portal" })).toHaveAttribute("href", "/chef");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders DailyPrepSheet KPI totals, skipped indicator, and triggers Mark Delivered cleanly", async () => {
    markDeliveredMock.mockResolvedValue({
      ok: true,
      data: {
        meal_day_id: "meal-1",
        status: "delivered",
        remaining_credits: 2,
        subscription_status: "active",
      },
    });

    const { container } = render(<DailyPrepSheet initialData={SAMPLE_PREP} />);
    expect(screen.getByText("Total Meals to Cook")).toBeInTheDocument();
    expect(screen.getByText("Tiffin Subscribers")).toBeInTheDocument();
    expect(screen.getByText("Single Pre-Orders")).toBeInTheDocument();
    expect(screen.getByText("Skipped Today")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mark Delivered" }));
    });
    await waitFor(() => {
      expect(markDeliveredMock).toHaveBeenCalledWith({ mealDayId: "meal-1" });
      expect(screen.getByText("Delivered")).toBeInTheDocument();
    });
  }, 15000);
});
