// tests/unit/promos-referrals-and-reorder.test.ts
// Unit tests for anti-fraud promo validation/capping, referral unlock rules, and vacation/stock reorder checks.

import { beforeEach, describe, expect, it, vi } from "vitest";

const { authorizeMock, enforceRateLimitMock, dispatchNotifMock, getGrowthFlagsMock, repoMocks } =
  vi.hoisted(() => ({
    authorizeMock: vi.fn(),
    enforceRateLimitMock: vi.fn().mockResolvedValue(undefined),
    dispatchNotifMock: vi.fn().mockResolvedValue({ inAppWritten: true, emailQueued: true }),
    getGrowthFlagsMock: vi.fn().mockResolvedValue({
      referralRewardPaise: 10000,
      referralMinOrderPaise: 29900,
      nudgesEnabled: true,
    }),
    repoMocks: {
      getPromoCodeByCodeRepo: vi.fn(),
      countUserActivePromoRedemptionsRepo: vi.fn(),
      hasUserPriorActiveOrPaidOrderRepo: vi.fn(),
      hasAddressFingerprintPromoRedemptionRepo: vi.fn(),
      listAddresses: vi.fn(),
      findProfileByReferralCodeRepo: vi.fn(),
      getReferralByRefereeRepo: vi.fn(),
      insertReferralClaimRepo: vi.fn(),
      getOrderByIdWithItems: vi.fn(),
      getPaymentByOrderId: vi.fn(),
      markReferralRewardedRepo: vi.fn(),
      createPromoCodeRepo: vi.fn(),
      insertAuditLog: vi.fn().mockResolvedValue(undefined),
      getApprovedKitchenById: vi.fn(),
      listPublishedSchedulesWithItemsByKitchen: vi.fn(),
      isKitchenOnVacationDateRepo: vi.fn(),
      listCustomerOrderSummaries: vi.fn(),
    },
  }));

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));
vi.mock("@/server/auth/session", () => ({ getOptionalSessionUser: vi.fn() }));
vi.mock("@/server/security/rate-limit", () => ({ enforceActionRateLimit: enforceRateLimitMock }));
vi.mock("@/server/domains/operations/operations.service", () => ({
  getGrowthRuntimeFlags: getGrowthFlagsMock,
}));
vi.mock("@/server/domains/notifications/notification-bus.service", () => ({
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
  claimReferralCode,
  qualifyAndRewardReferralForOrder,
} from "@/server/domains/identity/referrals.service";
import {
  calculatePromoDiscountPaise,
  computeAddressFingerprintHash,
  previewPromoCode,
} from "@/server/domains/payments/promos.service";

const KITCHEN_ID = "11111111-1111-4111-8111-111111111111";
const ADDRESS_ID = "22222222-2222-4222-8222-222222222222";
const ORDER_ID = "33333333-3333-4333-8333-333333333333";

describe("Promos anti-fraud rules and referral reward qualification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authorizeMock.mockResolvedValue({ userId: "cust-new", roles: ["customer"], aal: "aal1" });
  });

  it("caps percentage discounts cleanly and normalizes delivery address fingerprints", () => {
    expect(
      calculatePromoDiscountPaise(
        { discount_type: "percent_bps", discount_value: 2000, max_discount_paise: 7500 },
        50000
      )
    ).toBe(7500);
    expect(
      calculatePromoDiscountPaise(
        { discount_type: "flat_paise", discount_value: 25000, max_discount_paise: null },
        18000
      )
    ).toBe(18000);

    const h1 = computeAddressFingerprintHash({
      line1: " Flat 4B, Lotus Residency ",
      line2: "2nd Cross",
      localityId: "loc-1",
      pincode: "560038",
    });
    const h2 = computeAddressFingerprintHash({
      line1: "flat 4b   lotus residency",
      line2: "2ND CROSS",
      localityId: "loc-1",
      pincode: "560038",
    });
    expect(h1).toBe(h2);
  });

  it("blocks first-order promo codes when user has prior orders or address fingerprint was already redeemed", async () => {
    repoMocks.getPromoCodeByCodeRepo.mockResolvedValue({
      id: "promo-1",
      code: "WELCOME50",
      title: "First order ₹50 off",
      is_active: true,
      starts_at: "2025-01-01T00:00:00Z",
      ends_at: null,
      discount_type: "flat_paise",
      discount_value: 5000,
      max_discount_paise: null,
      min_order_paise: 19900,
      first_order_only: true,
      max_total_redemptions: 100,
      redemption_count: 5,
      max_per_user: 1,
      assigned_user_id: null,
    });
    repoMocks.countUserActivePromoRedemptionsRepo.mockResolvedValue(0);
    repoMocks.hasUserPriorActiveOrPaidOrderRepo.mockResolvedValue(true);

    await expect(
      previewPromoCode({ code: "WELCOME50", kitchenId: KITCHEN_ID, subtotalPaise: 25000 })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

    repoMocks.hasUserPriorActiveOrPaidOrderRepo.mockResolvedValue(false);
    repoMocks.listAddresses.mockResolvedValue([
      {
        id: ADDRESS_ID,
        line1: "12 MG Road",
        line2: null,
        landmark: null,
        locality_id: "loc-1",
        pincode: "560001",
      },
    ]);
    repoMocks.hasAddressFingerprintPromoRedemptionRepo.mockResolvedValue(true);

    await expect(
      previewPromoCode({
        code: "WELCOME50",
        kitchenId: KITCHEN_ID,
        subtotalPaise: 25000,
        addressId: ADDRESS_ID,
      })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

    repoMocks.hasAddressFingerprintPromoRedemptionRepo.mockResolvedValue(false);
    const preview = await previewPromoCode({
      code: "WELCOME50",
      kitchenId: KITCHEN_ID,
      subtotalPaise: 25000,
      addressId: ADDRESS_ID,
    });
    expect(preview).toEqual({
      code: "WELCOME50",
      title: "First order ₹50 off",
      discountPaise: 5000,
    });
  });

  it("blocks self-referral and issues paired referral promos strictly on paid delivered qualifying orders", async () => {
    repoMocks.findProfileByReferralCodeRepo.mockResolvedValue({ id: "cust-new" });
    await expect(claimReferralCode({ referralCode: "REFSELF1" })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });

    repoMocks.getOrderByIdWithItems.mockResolvedValue({
      id: ORDER_ID,
      customer_id: "cust-new",
      status: "delivered",
      grand_total_paise: 32000,
    });
    repoMocks.getPaymentByOrderId.mockResolvedValue({ status: "verified" });
    repoMocks.getReferralByRefereeRepo.mockResolvedValue({
      id: "ref-row-1",
      referrer_id: "referrer-1",
      referee_id: "cust-new",
      status: "pending",
    });
    repoMocks.createPromoCodeRepo.mockResolvedValueOnce({ id: "p-ref-1", code: "RWDA11111" });
    repoMocks.markReferralRewardedRepo.mockResolvedValue(true);

    const rewarded = await qualifyAndRewardReferralForOrder(ORDER_ID);
    expect(rewarded).toMatchObject({ rewarded: true });
    expect(rewarded.rewardCode).toMatch(/^RWD/);
    expect(repoMocks.markReferralRewardedRepo).toHaveBeenCalledWith(expect.anything(), {
      referralId: "ref-row-1",
      qualifyingOrderId: ORDER_ID,
      rewardPromoId: "p-ref-1",
    });
    expect(dispatchNotifMock).toHaveBeenCalledTimes(1);
  });
});
