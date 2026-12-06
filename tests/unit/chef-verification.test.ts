// tests/unit/chef-verification.test.ts
// Unit tests for staged chef verification updates, AAL2 admin approval/rejection, and cover upload gating.

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "99999999-9999-4999-8999-999999999999";
const KITCHEN_ID = "22222222-2222-4222-8222-222222222222";
const REQ_ID = "33333333-3333-4333-8333-333333333333";

describe("Staged Chef Verification & Cover Photo Approval Enforcement", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("stages chef verification update without mutating live kitchens and blocks foreign kyc/ keys", async () => {
    const upsertPendingMock = vi.fn().mockResolvedValue({
      id: REQ_ID,
      kitchen_id: KITCHEN_ID,
      user_id: USER_ID,
      status: "pending",
      proposed_legal_full_name: "Sunita Devi",
      proposed_gender: null,
      proposed_date_of_birth: null,
      proposed_private_phone: null,
      proposed_kyc_doc_key: `kyc/${USER_ID}/identity_proof/id.jpg`,
      proposed_fssai_doc_key: null,
      proposed_kitchen_photo_key: null,
      publish_kitchen_photo: true,
      admin_notes: null,
      reviewed_at: null,
      created_at: "2026-12-01T00:00:00.000Z",
      updated_at: "2026-12-01T00:00:00.000Z",
    });

    const notifyVerifMock = vi.fn().mockResolvedValue(undefined);
    vi.doMock("@/server/domains/kitchens/partner-notifications", () => ({
      notifyVerificationRequestReviewed: vi.fn().mockResolvedValue(undefined),
      notifyVerificationRequestSubmitted: notifyVerifMock,
    }));
    vi.doMock("@/server/auth/authorize", () => ({
      authorize: vi.fn().mockResolvedValue({
        userId: USER_ID,
        fullName: "Sunita",
        phoneE164: "+919876543210",
        roles: ["chef"],
        aal: "aal1",
      }),
    }));
    vi.doMock("@/server/data/repositories", () => ({
      getChefPrivateProfileByUserId: vi.fn(),
      getChefVerificationRequestById: vi.fn(),
      getKitchenByOwnerId: vi.fn().mockResolvedValue({ id: KITCHEN_ID, status: "approved" }),
      getKitchenSlugById: vi.fn(),
      listChefVerificationRequestsByKitchen: vi.fn(),
      listPendingAdminVerificationRequests: vi.fn(),
      reviewChefVerificationRequestRpc: vi.fn(),
      upsertPendingChefVerificationRequest: upsertPendingMock,
    }));

    const { submitChefVerificationUpdate } =
      await import("@/server/domains/kitchens/chef-verification.service");

    await expect(
      submitChefVerificationUpdate(
        { kycDocKey: `kyc/${OTHER_USER_ID}/identity_proof/stolen.jpg` },
        {} as never
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const staged = await submitChefVerificationUpdate(
      { legalFullName: "Sunita Devi", kycDocKey: `kyc/${USER_ID}/identity_proof/id.jpg` },
      {} as never
    );
    expect(staged.status).toBe("pending");
    expect(upsertPendingMock).toHaveBeenCalledTimes(1);
    expect(notifyVerifMock).toHaveBeenCalledTimes(1);
  });

  it("enforces aal2 admin review: approves with cover promotion, or rejects leaving live state untouched", async () => {
    const promoteMock = vi
      .fn()
      .mockResolvedValue("https://cdn.foodxo.test/kitchens/k1/cover/a.jpg");
    const reviewRpcMock = vi.fn().mockResolvedValue({
      request_id: REQ_ID,
      kitchen_id: KITCHEN_ID,
      status: "approved",
      is_verified_chef: true,
      cover_image_url: "https://cdn.foodxo.test/kitchens/k1/cover/a.jpg",
    });
    const authorizeMock = vi.fn().mockResolvedValue({
      userId: OTHER_USER_ID,
      fullName: "Admin",
      phoneE164: null,
      roles: ["admin"],
      aal: "aal2",
    });

    const notifyVerifMock = vi.fn().mockResolvedValue(undefined);
    vi.doMock("@/server/domains/kitchens/partner-notifications", () => ({
      notifyVerificationRequestReviewed: vi.fn().mockResolvedValue(undefined),
      notifyVerificationRequestSubmitted: notifyVerifMock,
    }));
    vi.doMock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));
    vi.doMock("@/server/adapters/storage/kitchen-cover-storage", () => ({
      promotePrivateKycPhotoToPublicCover: promoteMock,
    }));
    vi.doMock("@/server/data/repositories", () => ({
      getChefPrivateProfileByUserId: vi.fn(),
      getChefVerificationRequestById: vi.fn().mockResolvedValue({
        id: REQ_ID,
        kitchen_id: KITCHEN_ID,
        user_id: USER_ID,
        status: "pending",
        proposed_kitchen_photo_key: `kyc/${USER_ID}/kitchen_photo/p.jpg`,
        publish_kitchen_photo: true,
      }),
      getKitchenByOwnerId: vi.fn(),
      getKitchenSlugById: vi.fn().mockResolvedValue("sunita-rasoi"),
      listChefVerificationRequestsByKitchen: vi.fn(),
      listPendingAdminVerificationRequests: vi.fn(),
      reviewChefVerificationRequestRpc: reviewRpcMock,
      upsertPendingChefVerificationRequest: vi.fn(),
    }));

    const { reviewChefVerificationRequest } =
      await import("@/server/domains/kitchens/chef-verification.service");

    const approved = await reviewChefVerificationRequest(
      {
        requestId: REQ_ID,
        decision: "approved",
        grantVerifiedBadge: true,
        fssaiVerified: true,
        approveKitchenPhoto: true,
      },
      {} as never
    );
    expect(approved.is_verified_chef).toBe(true);
    expect(authorizeMock).toHaveBeenCalledWith(
      expect.objectContaining({ requiredRole: "admin", requireAdminAal2: true })
    );
    expect(promoteMock).toHaveBeenCalledTimes(1);
    expect(reviewRpcMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        decision: "approved",
        grantVerifiedBadge: true,
        coverImageUrl: "https://cdn.foodxo.test/kitchens/k1/cover/a.jpg",
      })
    );

    vi.clearAllMocks();
    reviewRpcMock.mockResolvedValueOnce({
      request_id: REQ_ID,
      kitchen_id: KITCHEN_ID,
      status: "rejected",
      is_verified_chef: false,
      cover_image_url: null,
    });
    const rejected = await reviewChefVerificationRequest(
      { requestId: REQ_ID, decision: "rejected", adminNotes: "Blurry Govt ID photo" },
      {} as never
    );
    expect(rejected.status).toBe("rejected");
    expect(promoteMock).not.toHaveBeenCalled();
  });

  it("blocks direct chef cover mutation and routes cover uploads through private kyc/ + pending verification", async () => {
    vi.stubEnv("R2_ACCOUNT_ID", "1234567890abcdef");
    vi.stubEnv("R2_ACCESS_KEY_ID", "test-access-key");
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "test-secret-key-0123456789");
    vi.stubEnv("R2_BUCKET_NAME", "foodxo-private");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 200 })));

    const submitMock = vi.fn().mockResolvedValue({ id: REQ_ID, status: "pending" });
    const notifyVerifMock = vi.fn().mockResolvedValue(undefined);
    vi.doMock("@/server/domains/kitchens/partner-notifications", () => ({
      notifyVerificationRequestReviewed: vi.fn().mockResolvedValue(undefined),
      notifyVerificationRequestSubmitted: notifyVerifMock,
    }));
    vi.doMock("@/server/auth/authorize", () => ({
      authorize: vi.fn().mockResolvedValue({
        userId: USER_ID,
        fullName: "Sunita",
        phoneE164: "+919876543210",
        roles: ["chef"],
        aal: "aal1",
      }),
    }));
    vi.doMock("@/server/data/repositories", () => ({
      getApprovedKitchenById: vi.fn(),
      getKitchenByOwnerId: vi.fn().mockResolvedValue({ id: KITCHEN_ID, status: "approved" }),
      getKitchenBySlug: vi.fn(),
      listActiveKitchensByLocality: vi.fn(),
      listApprovedKitchens: vi.fn(),
      updateKitchenOperationalStatus: vi.fn(),
    }));
    vi.doMock("@/server/domains/kitchens/chef-verification.service", () => ({
      submitChefVerificationUpdate: submitMock,
    }));

    const { updateChefKitchenCoverImage, uploadChefKitchenCoverBytes } =
      await import("@/server/domains/kitchens/kitchens.service");

    await expect(
      updateChefKitchenCoverImage("https://evil.test/a.jpg", {} as never)
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const jpegBytes = new Uint8Array(
      await sharp({
        create: { width: 64, height: 64, channels: 3, background: { r: 220, g: 130, b: 60 } },
      })
        .jpeg({ quality: 82 })
        .toBuffer()
    );
    const uploaded = await uploadChefKitchenCoverBytes(jpegBytes, {} as never);
    expect(uploaded.ok).toBe(true);
    if (uploaded.ok) {
      expect(uploaded.pendingApproval).toBe(true);
      expect(uploaded.objectKey).toMatch(new RegExp(`^kyc/${USER_ID}/kitchen_photo/.+\\.webp$`));
      expect(submitMock).toHaveBeenCalledWith(
        { kitchenPhotoKey: uploaded.objectKey, publishKitchenPhoto: true },
        expect.anything()
      );
    }
  });
});
