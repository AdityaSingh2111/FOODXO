// tests/unit/reviews-and-favorites.test.ts
// Unit tests for verified buyer reviews, chef single replies, aal2 moderation, favorites, and AggregateRating JSON-LD.

import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  authorizeMock,
  getOptionalSessionMock,
  enforceRateLimitMock,
  revalidatePublicKitchensMock,
  dispatchNotifMock,
  repoMocks,
} = vi.hoisted(() => ({
  authorizeMock: vi.fn(),
  getOptionalSessionMock: vi.fn(),
  enforceRateLimitMock: vi.fn().mockResolvedValue(undefined),
  revalidatePublicKitchensMock: vi.fn(),
  dispatchNotifMock: vi.fn().mockResolvedValue({ inAppWritten: true, emailQueued: false }),
  repoMocks: {
    getApprovedKitchenById: vi.fn(),
    getKitchenByOwnerId: vi.fn(),
    getKitchenOwnerProfileId: vi.fn(),
    getKitchenReviewByIdRepo: vi.fn(),
    getKitchenReviewByOrderIdRepo: vi.fn(),
    getKitchenSlugById: vi.fn(),
    getOrderByIdWithItems: vi.fn(),
    insertAuditLog: vi.fn().mockResolvedValue(undefined),
    insertKitchenReviewRepo: vi.fn(),
    listKitchenReviewsForModerationRepo: vi.fn(),
    saveChefReviewReplyRepo: vi.fn(),
    setKitchenReviewHiddenRepo: vi.fn(),
    listUserFavoriteKitchenIdsRepo: vi.fn(),
    toggleFavoriteKitchenRepo: vi.fn(),
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));
vi.mock("@/server/auth/session", () => ({ getOptionalSessionUser: getOptionalSessionMock }));
vi.mock("@/server/security/rate-limit", () => ({ enforceActionRateLimit: enforceRateLimitMock }));
vi.mock("@/server/cache/catalog-cache", () => ({
  revalidatePublicKitchens: revalidatePublicKitchensMock,
}));
vi.mock("@/server/domains/notifications/notification-bus.service", () => ({
  dispatchToActiveAdmins: vi.fn().mockResolvedValue(1),
  tryDispatchNotification: dispatchNotifMock,
}));
vi.mock("@/server/data/supabase/server", () => ({
  createServerSupabaseClient: vi.fn().mockResolvedValue({}),
}));
vi.mock("@/server/data/supabase/service", () => ({
  createServiceRoleClient: vi.fn().mockReturnValue({}),
}));
vi.mock("@/server/data/repositories", () => repoMocks);

import {
  moderateKitchenReview,
  replyToKitchenReview,
  submitOrderReview,
} from "@/server/domains/engagement/reviews.service";

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const KITCHEN_ID = "22222222-2222-4222-8222-222222222222";
const REVIEW_ID = "33333333-3333-4333-8333-333333333333";

describe("Verified buyer reviews, chef replies, and aal2 moderation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authorizeMock.mockResolvedValue({ userId: "cust-1", roles: ["customer"], aal: "aal1" });
  });

  it("blocks reviews on non-delivered orders or duplicate submissions", async () => {
    repoMocks.getOrderByIdWithItems.mockResolvedValue({
      id: ORDER_ID,
      customer_id: "cust-1",
      kitchen_id: KITCHEN_ID,
      status: "preparing",
      order_number: "ORD-101",
    });

    await expect(
      submitOrderReview({ orderId: ORDER_ID, rating: 5, tags: ["Fresh & Hot"] })
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION" });

    repoMocks.getOrderByIdWithItems.mockResolvedValue({
      id: ORDER_ID,
      customer_id: "cust-1",
      kitchen_id: KITCHEN_ID,
      status: "delivered",
      order_number: "ORD-101",
    });
    repoMocks.getKitchenReviewByOrderIdRepo.mockResolvedValue({ id: REVIEW_ID });

    await expect(
      submitOrderReview({ orderId: ORDER_ID, rating: 5, tags: [] })
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("creates review on delivered order, invalidates cache tag, and notifies owning chef", async () => {
    repoMocks.getOrderByIdWithItems.mockResolvedValue({
      id: ORDER_ID,
      customer_id: "cust-1",
      kitchen_id: KITCHEN_ID,
      status: "delivered",
      order_number: "ORD-102",
    });
    repoMocks.getKitchenReviewByOrderIdRepo.mockResolvedValue(null);
    repoMocks.insertKitchenReviewRepo.mockResolvedValue({
      id: REVIEW_ID,
      order_id: ORDER_ID,
      kitchen_id: KITCHEN_ID,
      rating: 5,
      tags: ["Home-style Taste"],
      comment: "Felt just like ghar ka khana!",
      chef_reply: null,
    });
    repoMocks.getKitchenSlugById.mockResolvedValue("annapurna-rasoi");
    repoMocks.getKitchenOwnerProfileId.mockResolvedValue({
      ownerProfileId: "chef-user-1",
      displayName: "Annapurna Rasoi",
    });

    const created = await submitOrderReview({
      orderId: ORDER_ID,
      rating: 5,
      tags: ["Home-style Taste"],
      comment: "Felt just like ghar ka khana!",
    });

    expect(created.id).toBe(REVIEW_ID);
    expect(revalidatePublicKitchensMock).toHaveBeenCalledWith("annapurna-rasoi");
    expect(dispatchNotifMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "chef-user-1",
        category: "order",
        dedupeKey: `review:new:${REVIEW_ID}`,
      }),
      expect.any(Object)
    );
  });

  it("enforces single chef reply and aal2 admin moderation with audit logging", async () => {
    authorizeMock.mockResolvedValue({ userId: "chef-1", roles: ["chef"], aal: "aal1" });
    repoMocks.getKitchenByOwnerId.mockResolvedValue({ id: KITCHEN_ID, slug: "annapurna-rasoi" });
    repoMocks.getKitchenReviewByIdRepo.mockResolvedValue({
      id: REVIEW_ID,
      kitchen_id: KITCHEN_ID,
      chef_reply: "Thank you!",
    });

    await expect(
      replyToKitchenReview({ reviewId: REVIEW_ID, reply: "Second reply attempt" })
    ).rejects.toMatchObject({ code: "CONFLICT" });

    repoMocks.getKitchenReviewByIdRepo.mockResolvedValue({
      id: REVIEW_ID,
      kitchen_id: KITCHEN_ID,
      chef_reply: null,
    });
    repoMocks.saveChefReviewReplyRepo.mockResolvedValue({
      id: REVIEW_ID,
      chef_reply: "Dhanyavaad!",
    });
    await replyToKitchenReview({ reviewId: REVIEW_ID, reply: "Dhanyavaad!" });
    expect(revalidatePublicKitchensMock).toHaveBeenCalledWith("annapurna-rasoi");

    authorizeMock.mockResolvedValue({ userId: "admin-1", roles: ["admin"], aal: "aal2" });
    repoMocks.setKitchenReviewHiddenRepo.mockResolvedValue({
      id: REVIEW_ID,
      kitchen_id: KITCHEN_ID,
      is_hidden: true,
    });
    repoMocks.getApprovedKitchenById.mockResolvedValue({ slug: "annapurna-rasoi" });
    await moderateKitchenReview({ reviewId: REVIEW_ID, isHidden: true });

    expect(authorizeMock).toHaveBeenCalledWith(
      expect.objectContaining({ requiredRole: "admin", requireAdminAal2: true })
    );
    expect(repoMocks.insertAuditLog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: "review.hidden", entityId: REVIEW_ID })
    );
  });
});
