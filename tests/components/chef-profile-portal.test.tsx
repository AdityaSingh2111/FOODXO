// @vitest-environment jsdom
// tests/components/chef-profile-portal.test.tsx
// Component + vitest-axe tests for /chef/profile legacy setup, pending draft pre-fill, rejected alerts, no-op guard, and upload relay.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";

const { requestUploadMock, submitUpdateMock } = vi.hoisted(() => ({
  requestUploadMock: vi.fn(),
  submitUpdateMock: vi.fn(),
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

import { ChefProfileEditor } from "@/features/chef/chef-profile-editor";

import type { ChefVerificationStateResponse } from "@/lib/domain/chef-verification.types";

const BASE_KITCHEN = {
  id: "k-1",
  displayName: "Sunita Rasoi",
  slug: "sunita-rasoi",
  status: "approved",
  isVerifiedChef: false,
  coverImageUrl: null,
};

describe("Unified /chef/profile Editor & Doc Upload Panel", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("handles legacy profile === null setup, validates fields, enforces no-op guard, and submits updates cleanly", async () => {
    submitUpdateMock.mockResolvedValue({
      ok: true,
      data: {
        id: "req-1",
        kitchenId: "k-1",
        userId: "u-1",
        status: "pending",
        proposedLegalFullName: "Sunita Devi",
        proposedGender: "female",
        proposedDateOfBirth: "1988-04-12",
        proposedPrivatePhone: "+919876543210",
        proposedKycDocKey: null,
        proposedFssaiDocKey: null,
        proposedKitchenPhotoKey: null,
        publishKitchenPhoto: true,
        adminNotes: null,
        reviewedAt: null,
        createdAt: "2026-12-02T00:00:00.000Z",
        updatedAt: "2026-12-02T00:00:00.000Z",
      },
    });

    const state: ChefVerificationStateResponse = {
      kitchen: BASE_KITCHEN,
      privateProfile: null,
      pendingRequest: null,
      latestRejectedRequest: null,
    };

    const { container } = render(<ChefProfileEditor initialState={state} storageAvailable />);
    expect(screen.getByText(/private verification profile isn't set up yet/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to Overview/i })).toHaveAttribute(
      "href",
      "/chef"
    );
    expect(screen.getAllByText("Not uploaded")).toHaveLength(3);
    expect(await axe(container)).toHaveNoViolations();

    fireEvent.click(screen.getByRole("button", { name: "Submit for Admin Approval" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Make at least one change/i);
    expect(submitUpdateMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Full Legal Name (as on Govt ID)"), {
      target: { value: "Sunita Devi" },
    });
    fireEvent.change(screen.getByLabelText("Gender"), { target: { value: "female" } });
    fireEvent.change(screen.getByLabelText("Date of Birth"), { target: { value: "1988-04-12" } });
    fireEvent.change(screen.getByLabelText("Private Mobile Number"), {
      target: { value: "9876543210" },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Submit for Admin Approval" }));
    });
    await waitFor(() =>
      expect(submitUpdateMock).toHaveBeenCalledWith({
        legalFullName: "Sunita Devi",
        gender: "female",
        dateOfBirth: "1988-04-12",
        privatePhone: "+919876543210",
        publishKitchenPhoto: true,
      })
    );
    expect(screen.getByText("Pending Admin Review")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update Pending Request" })).toBeInTheDocument();
  });

  it("shows rejected adminNotes banner, pre-fills pending draft, and handles CORS relay + storageUnavailable fallback", async () => {
    const createUrlSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:id-preview");
    const revokeUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    requestUploadMock.mockResolvedValue({
      ok: true,
      data: {
        configured: true,
        storageUnavailable: false,
        uploadUrl: "https://r2.test/kyc/u1/identity_proof/id.jpg?sig=1",
        objectKey: "kyc/u1/identity_proof/id.jpg",
        expiresInSeconds: 120,
      },
    });
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("CORS"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, objectKey: "kyc/u1/identity_proof/relayed.jpg" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    const rejectedState: ChefVerificationStateResponse = {
      kitchen: BASE_KITCHEN,
      privateProfile: {
        userId: "u-1",
        kitchenId: "k-1",
        legalFullName: "Sunita Devi",
        gender: "female",
        dateOfBirth: "1988-04-12",
        privatePhone: "+919876543210",
        kycDocKey: "kyc/u-1/identity_proof/old.jpg",
        fssaiDocKey: "kyc/u-1/fssai_certificate/fssai.pdf",
        kitchenPhotoKey: null,
        kycVerifiedAt: null,
        fssaiVerifiedAt: "2026-12-01T00:00:00.000Z",
        verifiedBy: "admin-1",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
      pendingRequest: null,
      latestRejectedRequest: {
        id: "req-rej",
        kitchenId: "k-1",
        userId: "u-1",
        status: "rejected",
        proposedLegalFullName: null,
        proposedGender: null,
        proposedDateOfBirth: null,
        proposedPrivatePhone: null,
        proposedKycDocKey: null,
        proposedFssaiDocKey: null,
        proposedKitchenPhotoKey: null,
        publishKitchenPhoto: true,
        adminNotes: "Govt ID blurry",
        reviewedAt: "2026-12-01T05:00:00.000Z",
        createdAt: "2026-12-01T04:00:00.000Z",
        updatedAt: "2026-12-01T05:00:00.000Z",
      },
    };

    const { container } = render(
      <ChefProfileEditor initialState={rejectedState} storageAvailable />
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Govt ID blurry");
    expect(screen.getByText("Verified")).toBeInTheDocument();
    expect(screen.getByText("On file")).toBeInTheDocument();

    const idInput = document.getElementById("kyc-upload-identity_proof") as HTMLInputElement;
    fireEvent.change(idInput, {
      target: { files: [new File(["jpg"], "pan.jpg", { type: "image/jpeg" })] },
    });
    await waitFor(() =>
      expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/partner/kyc-upload", expect.anything())
    );
    expect(screen.getByText("Pending approval")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    cleanup();
    render(
      <ChefProfileEditor
        storageAvailable={false}
        initialState={{
          ...rejectedState,
          pendingRequest: {
            ...rejectedState.latestRejectedRequest!,
            status: "pending",
            proposedLegalFullName: "Sunita Pending Name",
            proposedKycDocKey: "kyc/u-1/id.jpg",
          },
        }}
      />
    );
    expect(
      screen.getByText(/Online document upload is temporarily unavailable/i)
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue("Sunita Pending Name")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update Pending Request" })).toBeInTheDocument();
    createUrlSpy.mockRestore();
    revokeUrlSpy.mockRestore();
  });
});
