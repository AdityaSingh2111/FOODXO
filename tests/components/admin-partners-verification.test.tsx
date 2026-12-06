// @vitest-environment jsdom
// tests/components/admin-partners-verification.test.tsx
// Component + vitest-axe tests for /admin overview breakdown, /admin/partners tabs, PII diffs, smart checkboxes, and rejection chips.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { refreshMock, reviewAppMock, reviewReqMock } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  reviewAppMock: vi.fn(),
  reviewReqMock: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: refreshMock }),
}));
vi.mock("@/server/actions/admin-ops.actions", () => ({
  reviewPartnerApplicationAction: reviewAppMock,
  reviewChefVerificationRequestAction: reviewReqMock,
  retryFailedOutboxItemAction: vi.fn(),
}));

import { AdminOpsOverview } from "@/features/admin/admin-ops-overview";
import { AdminPartnersTabs } from "@/features/admin/admin-partners-tabs";

import type { PartnerKycQueueItemView } from "@/features/admin/admin-ops.types";
import type { AdminVerificationRequestItem } from "@/lib/domain/chef-verification.types";

const INCOMPLETE_APP: PartnerKycQueueItemView = {
  id: "app-incomplete",
  userId: "u-1",
  kitchenName: "Maya Kitchen",
  applicantName: "Maya Verma",
  applicantEmail: "maya@test.local",
  localityName: "South Block",
  addressLine: "12 Park Road",
  latitude: 28.61,
  longitude: 77.21,
  deliveryRadiusKm: 5,
  fssaiNumber: "13326099001122",
  cuisineSummary: "Home meals",
  isPureVeg: true,
  allGuidelinesAccepted: true,
  guidelinesAcceptedAt: "2026-12-01T00:00:00.000Z",
  status: "submitted",
  adminNote: null,
  createdKitchenId: null,
  updatedAt: "2026-12-01T00:00:00.000Z",
  documents: [
    { slot: "fssai_certificate", label: "FSSAI Certificate", objectKey: null, previewUrl: null },
    { slot: "identity_proof", label: "Government ID", objectKey: null, previewUrl: null },
    { slot: "kitchen_photo", label: "Kitchen Photo", objectKey: null, previewUrl: null },
  ],
};

const UPDATE_REQ: AdminVerificationRequestItem = {
  id: "11111111-1111-4111-8111-111111111111",
  kitchenId: "22222222-2222-4222-8222-222222222222",
  kitchenDisplayName: "Sunita Rasoi",
  kitchenSlug: "sunita-rasoi",
  kitchenVerified: true,
  currentCoverImageUrl: "https://cdn.test/cover-old.jpg",
  userId: "u-2",
  applicantEmail: "sunita@test.local",
  status: "pending",
  publishKitchenPhoto: true,
  updatedAt: "2026-12-02T00:00:00.000Z",
  currentProfile: {
    userId: "u-2",
    kitchenId: "22222222-2222-4222-8222-222222222222",
    legalFullName: "Sunita Devi",
    gender: "female",
    dateOfBirth: "1988-04-12",
    privatePhone: "+919876543210",
    kycDocKey: "kyc/u-2/identity_proof/id.jpg",
    fssaiDocKey: "kyc/u-2/fssai_certificate/fssai.pdf",
    kitchenPhotoKey: null,
    kycVerifiedAt: "2026-11-30T00:00:00.000Z",
    fssaiVerifiedAt: "2026-11-30T00:00:00.000Z",
    verifiedBy: "admin-1",
    updatedAt: "2026-11-30T00:00:00.000Z",
  },
  proposed: {
    legalFullName: "Sunita Devi Sharma",
    gender: null,
    dateOfBirth: null,
    privatePhone: "+919876543211",
    kycDocKey: null,
    fssaiDocKey: null,
    kitchenPhotoKey: "kyc/u-2/kitchen_photo/new.jpg",
  },
  previews: {
    kycDocUrl: "https://r2.test/signed/id.jpg",
    fssaiDocUrl: "https://r2.test/signed/fssai.pdf",
    kitchenPhotoUrl: "https://r2.test/signed/new.jpg",
  },
};

describe("/admin overview breakdown & /admin/partners verification tabs", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it("includes pending verification updates in AdminOpsOverview KPI card breakdown", async () => {
    const { container } = render(
      <AdminOpsOverview
        summary={{
          todayIst: "2026-12-02",
          activeSubscriptions: 2,
          todayMealsScheduled: 3,
          todayMealsDelivered: 1,
          todayMealsSkipped: 0,
          todaySingleOrders: 2,
          pendingOrderUtrs: 0,
          pendingSubscriptionUtrs: 0,
          pendingPaymentsTotal: 0,
          pendingPartnerApplications: 2,
          pendingVerificationRequests: 3,
          pendingRefunds: 0,
          totalDemandPings: 0,
          hasActionNeeded: true,
        }}
      />
    );
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("2 new · 3 updates")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Review Chef KYC \(5\)/i })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("guards verified checkbox when PII incomplete, shows PII diffs + signed links, and enforces rejection chips", async () => {
    reviewReqMock.mockResolvedValue({
      ok: true,
      data: {
        request_id: UPDATE_REQ.id,
        kitchen_id: UPDATE_REQ.kitchenId,
        status: "rejected",
        is_verified_chef: false,
        cover_image_url: null,
      },
    });

    const { container } = render(
      <AdminPartnersTabs
        initialApplications={[INCOMPLETE_APP]}
        initialVerificationRequests={[UPDATE_REQ]}
        storageConfigured
      />
    );

    const badgeCheckboxApp = screen.getByRole("checkbox", { name: /Verified Chef badge/i });
    expect(badgeCheckboxApp).toBeDisabled();
    expect(
      screen.getByText(/Complete personal details required to grant Verified Chef badge/i)
    ).toBeInTheDocument();

    const updatesTab = screen.getByRole("tab", { name: "Profile & Doc Updates (1)" });
    fireEvent.mouseDown(updatesTab, { button: 0 });
    fireEvent.click(updatesTab);

    expect(await screen.findByText("Sunita Rasoi")).toBeInTheDocument();
    expect(screen.getByText("Sunita Devi Sharma")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Open full document/i })).toHaveLength(3);

    const keepBadgeCheckbox = screen.getByRole("checkbox", {
      name: /Keep FOODXO Verified Chef badge/i,
    });
    expect(keepBadgeCheckbox).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: /Approve & publish sanitized kitchen photo/i })
    ).toBeChecked();
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/at least 3 characters/i);
    expect(reviewReqMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Govt ID blurry" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    });
    await waitFor(() =>
      expect(reviewReqMock).toHaveBeenCalledWith({
        requestId: UPDATE_REQ.id,
        decision: "rejected",
        grantVerifiedBadge: false,
        fssaiVerified: false,
        approveKitchenPhoto: false,
        adminNotes: "Govt ID blurry",
      })
    );
  }, 15000);
});
