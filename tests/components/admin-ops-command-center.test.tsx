// @vitest-environment jsdom
// tests/components/admin-ops-command-center.test.tsx
// Component interaction & vitest-axe WCAG checks for AdminOpsOverview, PartnerKycQueue, and DemandRadarTable.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { refreshMock, reviewActionMock, reviewVerificationMock } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  reviewActionMock: vi.fn(),
  reviewVerificationMock: vi.fn(),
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
    push: vi.fn(),
    refresh: refreshMock,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
}));
vi.mock("@/server/actions/admin-ops.actions", () => ({
  reviewPartnerApplicationAction: reviewActionMock,
  reviewChefVerificationRequestAction: reviewVerificationMock,
  retryFailedOutboxItemAction: vi.fn(),
}));

import { AdminOpsOverview } from "@/features/admin/admin-ops-overview";
import { DemandRadarTable } from "@/features/admin/demand-radar-table";
import { PartnerKycQueue } from "@/features/admin/partner-kyc-queue";

import type {
  AdminOpsOverviewView,
  DemandRadarReportView,
  PartnerKycQueueItemView,
} from "@/features/admin/admin-ops.types";

const OVERVIEW_MOCK: AdminOpsOverviewView = {
  todayIst: "2026-11-30",
  activeSubscriptions: 4,
  todayMealsScheduled: 5,
  todayMealsDelivered: 2,
  todayMealsSkipped: 1,
  todaySingleOrders: 3,
  pendingOrderUtrs: 1,
  pendingSubscriptionUtrs: 2,
  pendingPaymentsTotal: 3,
  pendingPartnerApplications: 1,
  pendingRefunds: 1,
  totalDemandPings: 6,
  hasActionNeeded: true,
};

const APP_MOCK: PartnerKycQueueItemView = {
  id: "11111111-1111-4111-8111-111111111111",
  userId: "22222222-2222-4222-8222-222222222222",
  kitchenName: "Annapurna Rasoi",
  applicantName: "Kavita Sharma",
  applicantEmail: "kavita@demo.local",
  localityName: "Central Sector Demo",
  addressLine: "18B Maple Courtyard",
  latitude: 28.6155,
  longitude: 77.211,
  deliveryRadiusKm: 5,
  fssaiNumber: "13326099001122",
  cuisineSummary: "Home vegetarian thalis",
  isPureVeg: true,
  allGuidelinesAccepted: true,
  guidelinesAcceptedAt: "2026-11-30T03:00:00.000Z",
  status: "submitted",
  adminNote: null,
  createdKitchenId: null,
  updatedAt: "2026-11-30T03:05:00.000Z",
  documents: [
    { slot: "fssai_certificate", label: "FSSAI Certificate", objectKey: null, previewUrl: null },
    { slot: "identity_proof", label: "Government ID", objectKey: null, previewUrl: null },
    { slot: "kitchen_photo", label: "Kitchen Photo", objectKey: null, previewUrl: null },
  ],
};

const RADAR_MOCK: DemandRadarReportView = {
  totalPings: 3,
  uniqueAreas: 2,
  topAreaLabel: "West Corridor Block A",
  areas: [
    {
      key: "west::110058",
      areaLabel: "West Corridor Block A",
      postalCode: "110058",
      requestCount: 2,
      uniqueContacts: 2,
      avgLat: 28.63075,
      avgLng: 77.08185,
      latestRequestedAt: "2026-11-30T04:00:00.000Z",
    },
  ],
};

describe("Prompt 15-D Admin Ops Command Center UI & Accessibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders AdminOpsOverview KPIs & action links with 0 axe violations", async () => {
    const { container } = render(<AdminOpsOverview summary={OVERVIEW_MOCK} />);
    expect(screen.getByText("Live Ops Command Center")).toBeInTheDocument();
    expect(screen.getByText("Active Tiffins")).toBeInTheDocument();
    expect(screen.getByText("AAL2 MFA Verified").parentElement).toHaveClass(
      "hidden",
      "md:inline-flex"
    );
    expect(screen.getByRole("heading", { name: "Action Needed" }).closest("section")).toHaveClass(
      "hidden",
      "md:block"
    );
    expect(screen.getByRole("link", { name: /Review Chef KYC/i })).toHaveAttribute(
      "href",
      "/admin/partners"
    );
    expect(screen.getByRole("link", { name: /View Demand Areas/i })).toHaveAttribute(
      "href",
      "/admin/demand"
    );
    expect(await axe(container)).toHaveNoViolations();
  }, 15000);

  it("validates feedback note in PartnerKycQueue, executes Approve decision, and passes axe", async () => {
    reviewActionMock.mockResolvedValue({
      ok: true,
      data: {
        application_id: APP_MOCK.id,
        status: "approved",
        created_kitchen_id: "33333333-3333-4333-8333-333333333333",
      },
    });

    const { container } = render(
      <PartnerKycQueue initialApplications={[APP_MOCK]} storageConfigured={false} />
    );

    expect(screen.getByText("Annapurna Rasoi")).toBeInTheDocument();
    expect(screen.queryByText(/R2 storage not configured locally/i)).toBeNull();
    expect(screen.getByText("FSSAI Certificate: Document not uploaded")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: "Request Changes" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/at least 3 characters/i);
    expect(reviewActionMock).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Approve & Provision Kitchen/i }));
    });
    await waitFor(() => {
      expect(reviewActionMock).toHaveBeenCalledWith({
        applicationId: APP_MOCK.id,
        decision: "approved",
        grantVerifiedBadge: false,
        fssaiVerified: false,
      });
      expect(refreshMock).toHaveBeenCalled();
    });
  }, 15000);

  it("renders DemandRadarTable grouped metrics and OpenStreetMap links with 0 axe violations", async () => {
    const { container } = render(<DemandRadarTable report={RADAR_MOCK} />);
    expect(screen.getByText("Total Unserved Pings")).toBeInTheDocument();
    expect(screen.getAllByText("West Corridor Block A").length).toBeGreaterThanOrEqual(2);
    expect(
      screen.getByRole("link", { name: /West Corridor Block A on OpenStreetMap/i })
    ).toHaveAttribute(
      "href",
      expect.stringContaining("openstreetmap.org/?mlat=28.63075&mlon=77.08185")
    );
    expect(await axe(container)).toHaveNoViolations();
  }, 15000);
});
