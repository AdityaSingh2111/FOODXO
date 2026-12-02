// @vitest-environment jsdom
// tests/components/partner-and-prep.test.tsx
// Component tests and vitest-axe WCAG audits for ChefOnboardingWizard, KycStatusTracker, and DailyPrepSheet.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const m = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  submitApp: vi.fn(),
  requestUpload: vi.fn(),
  markDelivered: vi.fn(),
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
    push: m.push,
    refresh: m.refresh,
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
vi.mock("@/server/actions/partner.actions", () => ({
  submitChefApplicationAction: m.submitApp,
  requestPartnerKycUploadUrlAction: m.requestUpload,
  markSubscriptionMealDeliveredAction: m.markDelivered,
}));

import { DailyPrepSheet } from "@/features/chef/daily-prep-sheet";
import { ChefOnboardingWizard } from "@/features/partner/chef-onboarding-wizard";
import { KycStatusTracker } from "@/features/partner/kyc-status-tracker";
import { PartnerApplyClient } from "@/features/partner/partner-apply-client";
import { EMPTY_GUIDELINES_CHECKLIST } from "@/features/partner/types";

import type { DailyPrepSheetView } from "@/features/chef/daily-prep-sheet";
import type { ChefApplicationView } from "@/features/partner/types";

const LOCALITIES = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Central Sector Demo",
    city: "New Delhi",
    slug: "central-sector-demo",
  },
] as const;
const BASE_APP: ChefApplicationView = {
  id: "app-1",
  kitchenName: "Sunita Rasoi",
  localityId: LOCALITIES[0].id,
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
const emptySlot = (slot: "breakfast" | "lunch" | "dinner") => ({
  slot,
  kpis: { totalToCook: 0, tiffinSubscribers: 0, singlePreOrders: 0, skippedToday: 0 },
  aggregatedItems: [],
  subscriberMeals: [],
  singleOrders: [],
});
const makeSubMeal = (
  mealDayId: string,
  subscriptionNumber: string,
  status: "scheduled" | "skipped"
) => ({
  mealDayId,
  subscriptionNumber,
  planName: "Weekly 6-Meal Lunch Tiffin",
  dietaryType: "veg",
  mealSlot: "lunch",
  status,
  customerName: "Aarav Customer",
  areaLabel: "Home — 12B Enclave (110016)",
  canMarkDelivered: status === "scheduled",
});
const SAMPLE_PREP: DailyPrepSheetView = {
  kitchenName: "Tiffin Ghar Kitchen",
  serviceDate: "2026-11-30",
  todayIst: "2026-11-30",
  tomorrowIst: "2026-12-01",
  breakfast: emptySlot("breakfast"),
  lunch: {
    slot: "lunch",
    kpis: { totalToCook: 3, tiffinSubscribers: 2, singlePreOrders: 1, skippedToday: 1 },
    aggregatedItems: [
      { key: "tiffin:weekly", kind: "tiffin", label: "Weekly 6-Meal Lunch Tiffin", quantity: 2 },
    ],
    subscriberMeals: [
      makeSubMeal("meal-1", "SUB-DEMO-TODAY-001", "scheduled"),
      makeSubMeal("meal-2", "SUB-DEMO-TODAY-SKIP-001", "skipped"),
    ],
    singleOrders: [],
  },
  dinner: emptySlot("dinner"),
};

describe("Prompt 15-C Partner Onboarding & Daily Prep UI + Accessibility", () => {
  beforeEach(() => vi.clearAllMocks());

  it("enforces mandatory guidelines sign-off in ChefOnboardingWizard, submits app, and passes axe", async () => {
    m.submitApp.mockResolvedValue({
      ok: true,
      data: { application_id: "app-1", status: "submitted" },
    });
    const onSubmitted = vi.fn();
    const { container } = render(
      <ChefOnboardingWizard
        initialApplication={null}
        localities={LOCALITIES}
        onSubmitted={onSubmitted}
      />
    );
    expect(await axe(container)).toHaveNoViolations();
    for (const [label, value] of [
      ["Kitchen name", "Sunita Rasoi"],
      ["14-digit FSSAI registration number", "13326011000421"],
      ["Kitchen street address", "42 Garden Enclave"],
      ["Specialty cuisine & daily menu summary", "Homestyle tiffins and dal"],
      ["Full Legal Name (as on Govt ID)", "Sunita Devi"],
      ["Gender", "female"],
      ["Date of Birth", "1988-04-12"],
      ["Private Mobile Number", "9876543210"],
    ] as const) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.click(screen.getByRole("button", { name: "Continue to Guidelines" }));
    const nextToKyc = screen.getByRole("button", { name: "Continue to KYC Upload" });
    expect(nextToKyc).toBeDisabled();
    for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
    expect(nextToKyc).toBeEnabled();
    expect(await axe(container)).toHaveNoViolations();
    fireEvent.click(nextToKyc);
    fireEvent.click(screen.getByRole("button", { name: "Review Application" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Submit Application" }));
    });
    await waitFor(() => {
      expect(m.submitApp).toHaveBeenCalledTimes(1);
      expect(onSubmitted).toHaveBeenCalledTimes(1);
    });
  }, 15000);

  it("renders KycStatusTracker across submitted, changes_requested, and approved states with 0 axe violations", async () => {
    const onEdit = vi.fn();
    const { container, rerender } = render(
      <KycStatusTracker application={BASE_APP} onEditResubmit={onEdit} />
    );
    const setStatus = (patch: Partial<ChefApplicationView>) =>
      rerender(
        <KycStatusTracker application={{ ...BASE_APP, ...patch }} onEditResubmit={onEdit} />
      );
    expect(screen.getByText("Submitted · Under review")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    setStatus({ status: "changes_requested", adminNote: "Upload clearer ID" });
    expect(screen.getByText("Upload clearer ID")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit & Resubmit" }));
    expect(onEdit).toHaveBeenCalledTimes(1);

    setStatus({ status: "approved", createdKitchenId: "k-1" });
    expect(screen.getByRole("link", { name: "Open Chef Portal" })).toHaveAttribute("href", "/chef");
    expect(await axe(container)).toHaveNoViolations();

    setStatus({ status: "rejected", adminNote: "Invalid FSSAI document" });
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
          existingKitchen={{ id: "k-1", displayName: "Tiffin Ghar Kitchen", status: "approved" }}
          localities={LOCALITIES}
        />
      </main>
    );
    expect(screen.getByText("Tiffin Ghar Kitchen")).toBeVisible();
    expect(screen.queryByText("Home Chef Onboarding Application")).toBeNull();
    expect(screen.getByRole("link", { name: "Open Chef Portal" })).toHaveAttribute("href", "/chef");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders DailyPrepSheet KPI totals, skipped indicator, and triggers Mark Delivered cleanly", async () => {
    m.markDelivered.mockResolvedValue({
      ok: true,
      data: {
        meal_day_id: "meal-1",
        status: "delivered",
        remaining_credits: 2,
        subscription_status: "active",
      },
    });
    const { container } = render(<DailyPrepSheet initialData={SAMPLE_PREP} />);
    for (const h of [
      "Total Meals to Cook",
      "Tiffin Subscribers",
      "Single Pre-Orders",
      "Skipped Today",
    ]) {
      expect(screen.getByText(h)).toBeInTheDocument();
    }
    expect(await axe(container)).toHaveNoViolations();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mark Delivered" }));
    });
    await waitFor(() => {
      expect(m.markDelivered).toHaveBeenCalledWith({ mealDayId: "meal-1" });
      expect(screen.getByText("Delivered")).toBeInTheDocument();
    });
  }, 15000);
});
