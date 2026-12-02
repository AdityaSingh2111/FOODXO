// @vitest-environment jsdom
// tests/components/kitchen-cover-visibility.test.tsx
// Component + vitest-axe tests for Home Kitchen Workspace visibility, VerifiedChefBadge, and chef cover submission.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { requestUploadMock, submitUpdateMock, upsertSubMock } = vi.hoisted(() => ({
  requestUploadMock: vi.fn(),
  submitUpdateMock: vi.fn(),
  upsertSubMock: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/server/actions/partner.actions", () => ({
  requestPartnerKycUploadUrlAction: requestUploadMock,
}));
vi.mock("@/server/actions/chef-profile.actions", () => ({
  submitChefVerificationUpdateAction: submitUpdateMock,
}));
vi.mock("@/server/actions/subscriptions.actions", () => ({
  createSubscriptionOrderAction: upsertSubMock,
}));

import { ChefProfileEditor } from "@/features/chef/chef-profile-editor";
import { ChefVerificationSummaryCard } from "@/features/chef/chef-verification-summary-card";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { KitchenCoverHeader } from "@/features/discovery/kitchen-cover-header";
import { PartnerKycStep } from "@/features/partner/partner-kyc-step";
import { KitchenStorefrontTabs } from "@/features/subscriptions/kitchen-storefront-tabs";

const WORKSPACE_URL = "https://cdn.foodxo.test/kitchens/k1/cover/workspace.jpg";

describe("Home Kitchen Workspace Photo, VerifiedChefBadge & Controls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renders VerifiedChefBadge across KitchenCard, KitchenCoverHeader, KitchenInfoSheet, and Daily Tiffins tab only when verified", async () => {
    const { container, rerender } = render(
      <main>
        <KitchenCard
          kitchen={{
            id: "k1",
            slug: "sunita-rasoi",
            displayName: "Sunita Rasoi",
            description: "Fresh vegetarian homestyle thalis.",
            isAcceptingOrders: true,
            fssaiNumber: "13326011000421",
            coverImageUrl: WORKSPACE_URL,
            isVerifiedChef: true,
          }}
        />
        <KitchenCoverHeader
          kitchenName="Sunita Rasoi"
          kitchenSlug="sunita-rasoi"
          description="Fresh vegetarian homestyle thalis."
          isAcceptingOrders
          isPureVeg
          isVerifiedChef
          fssaiNumber="13326011000421"
          localityName="Green Park"
          coverPhotoUrl={WORKSPACE_URL}
          kitchenPhotoUrl={WORKSPACE_URL}
          baseUrl="https://foodxo.test"
        />
        <KitchenStorefrontTabs
          kitchenId="11111111-1111-4111-8111-111111111111"
          kitchenSlug="sunita-rasoi"
          kitchenName="Sunita Rasoi"
          isAcceptingOrders
          isVerifiedChef
          schedules={[]}
          minOrderPaise={9900}
          freeDeliveryThresholdPaise={49900}
          tiffinPlans={[]}
          addresses={[]}
          isAuthenticated
          defaultStartDate="2026-12-03"
          maxStartDate="2027-01-30"
          kitchenPhotoUrl={WORKSPACE_URL}
          initialTab="tiffin-plans"
        />
      </main>
    );

    expect(screen.getByText("Verified Chef")).toBeInTheDocument();
    expect(screen.getAllByText("FOODXO Verified Chef").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Verified Home Kitchen Workspace")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: /Kitchen info & FSSAI/i }));
    await waitFor(() => {
      expect(screen.getByText("Home Kitchen Workspace")).toBeInTheDocument();
      expect(screen.getAllByText("FOODXO Verified Chef").length).toBeGreaterThanOrEqual(3);
    });
    expect(await axe(container)).toHaveNoViolations();

    rerender(
      <main>
        <KitchenCard
          kitchen={{
            id: "k2",
            slug: "plain-kitchen",
            displayName: "Plain Kitchen",
            description: "Fresh thalis.",
            isAcceptingOrders: true,
            fssaiNumber: null,
            isVerifiedChef: false,
          }}
        />
      </main>
    );
    expect(screen.queryByText("Verified Chef")).toBeNull();
    expect(screen.queryByText("FOODXO Verified Chef")).toBeNull();
  });

  it("defaults Step 3 publish workspace photo checkbox to checked and toggles cleanly", async () => {
    const onTogglePublishPhoto = vi.fn();
    const { container } = render(
      <PartnerKycStep
        kycDocKeys={{}}
        onUpdateKey={vi.fn()}
        onTogglePublishPhoto={onTogglePublishPhoto}
      />
    );

    const checkbox = screen.getByRole("checkbox", {
      name: /Show my kitchen workspace photo on my storefront once approved/i,
    });
    expect(checkbox).toBeChecked();
    expect(await axe(container)).toHaveNoViolations();
    fireEvent.click(checkbox);
    expect(onTogglePublishPhoto).toHaveBeenCalledWith(false);
  });

  it("consolidates /chef verification entry and stages workspace photos via submitChefVerificationUpdateAction", async () => {
    requestUploadMock.mockResolvedValue({
      ok: true,
      data: {
        configured: true,
        storageUnavailable: false,
        uploadUrl: "https://r2.test/kyc/u1/kitchen_photo/photo.jpg?sig=1",
        objectKey: "kyc/u1/kitchen_photo/photo.jpg",
        expiresInSeconds: 120,
      },
    });
    submitUpdateMock.mockResolvedValue({
      ok: true,
      data: {
        id: "req-1",
        kitchenId: "k1",
        userId: "u1",
        status: "pending",
        proposedLegalFullName: null,
        proposedGender: null,
        proposedDateOfBirth: null,
        proposedPrivatePhone: null,
        proposedKycDocKey: null,
        proposedFssaiDocKey: null,
        proposedKitchenPhotoKey: "kyc/u1/kitchen_photo/photo.jpg",
        publishKitchenPhoto: true,
        adminNotes: null,
        reviewedAt: null,
        createdAt: "2026-12-02T00:00:00.000Z",
        updatedAt: "2026-12-02T00:00:00.000Z",
      },
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));

    const { container } = render(
      <main className="space-y-4">
        <ChefVerificationSummaryCard
          kitchenName="Sunita Rasoi"
          isVerifiedChef={false}
          coverImageUrl={null}
          hasPendingRequest={false}
          hasRejectedRequest={false}
          isMissingDocs
        />
        <ChefProfileEditor
          storageAvailable
          initialState={{
            kitchen: {
              id: "k1",
              displayName: "Sunita Rasoi",
              slug: "sunita-rasoi",
              status: "approved",
              isVerifiedChef: false,
              coverImageUrl: null,
            },
            privateProfile: null,
            pendingRequest: null,
            latestRejectedRequest: null,
          }}
        />
      </main>
    );

    expect(screen.getByRole("link", { name: /Manage Profile & Docs/i })).toHaveAttribute(
      "href",
      "/chef/profile"
    );
    const input = document.getElementById("kyc-upload-kitchen_photo") as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["img"], "kitchen.jpg", { type: "image/jpeg" })] },
    });
    await waitFor(() => expect(screen.getByText("Pending approval")).toBeInTheDocument());

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Submit for Admin Approval/i }));
    });
    await waitFor(() =>
      expect(submitUpdateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          kitchenPhotoKey: "kyc/u1/kitchen_photo/photo.jpg",
          publishKitchenPhoto: true,
        })
      )
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
