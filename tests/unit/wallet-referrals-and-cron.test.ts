// tests/unit/wallet-referrals-and-cron.test.ts
// Unit tests covering referral rewards into promo wallet bucket and expire-orders promo expiry sweep.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("Referral Wallet Rewards & Promo Expiry Cron", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("sweeps expired promo credits cleanly alongside expire-orders cron", async () => {
    vi.stubEnv("CRON_SECRET", "wallet-cron-secret");
    const expireOrdersSpy = vi.fn().mockResolvedValue({
      expired_count: 1,
      expired_order_ids: ["ord-1"],
    });
    const expireWalletSpy = vi.fn().mockResolvedValue({
      expiredCount: 3,
      expiredPaise: 45_000,
    });

    vi.doMock("@/server/domains/orders/orders.service", () => ({
      expireUnpaidOrders: expireOrdersSpy,
    }));
    vi.doMock("@/server/domains/payments/wallet.service", () => ({
      expireDueWalletPromoCredits: expireWalletSpy,
    }));

    const { POST } = await import("@/app/api/cron/expire-orders/route");
    const res = await POST(
      new Request("https://example.com/api/cron/expire-orders", {
        method: "POST",
        headers: { Authorization: "Bearer wallet-cron-secret" },
      })
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      ok: true,
      expiredCount: 1,
      expiredWalletCreditsCount: 3,
      expiredWalletCreditsPaise: 45_000,
    });
  });

  it("credits referrer promo wallet on qualifying delivered order when referralRewardToWallet is enabled", async () => {
    const creditWalletSpy = vi.fn().mockResolvedValue({ transactionId: "tx-ref-1" });
    const markRewardedSpy = vi.fn().mockResolvedValue({ id: "ref-1" });
    const notifySpy = vi.fn();

    vi.doMock("@/server/data/supabase/service", () => ({
      createServiceRoleClient: vi.fn(() => ({})),
    }));
    vi.doMock("@/server/domains/operations/operations.service", () => ({
      getGrowthRuntimeFlags: vi.fn().mockResolvedValue({
        referralRewardPaise: 10_000,
        referralMinOrderPaise: 29_900,
        nudgesEnabled: true,
        referralRewardToWallet: true,
        walletPromoExpiryDays: 180,
      }),
    }));
    vi.doMock("@/server/domains/notifications/notification-bus.service", () => ({
      tryDispatchNotification: notifySpy,
    }));
    vi.doMock("@/server/data/repositories", () => ({
      getOrderByIdWithItems: vi.fn().mockResolvedValue({
        id: "ord-ref-1",
        order_number: "ORD-888",
        customer_id: "referee-1",
        status: "delivered",
        grand_total_paise: 35_000,
      }),
      getPaymentByOrderId: vi.fn().mockResolvedValue({ id: "pay-ref-1", status: "verified" }),
      getReferralByRefereeRepo: vi.fn().mockResolvedValue({
        id: "ref-row-1",
        referrer_id: "referrer-1",
        referee_id: "referee-1",
        status: "pending",
      }),
      creditWalletRpc: creditWalletSpy,
      markReferralRewardedRepo: markRewardedSpy,
      insertAuditLog: vi.fn().mockResolvedValue(undefined),
      createPromoCodeRepo: vi.fn(),
      findProfileByReferralCodeRepo: vi.fn(),
      getProfileReferralCodeRepo: vi.fn(),
      hasUserPriorActiveOrPaidOrderRepo: vi.fn(),
      insertReferralClaimRepo: vi.fn(),
      listReferralsByReferrerRepo: vi.fn(),
      listUserAssignedPromosRepo: vi.fn(),
      setProfileReferralCodeRepo: vi.fn(),
    }));

    const { qualifyAndRewardReferralForOrder } =
      await import("@/server/domains/identity/referrals.service");
    const out = await qualifyAndRewardReferralForOrder("ord-ref-1");

    expect(out.rewarded).toBe(true);
    expect(creditWalletSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        userId: "referrer-1",
        bucket: "promo",
        sourceType: "referral_reward",
        amountPaise: 10_000,
      })
    );
    expect(notifySpy).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "referrer-1", actionUrl: "/wallet" }),
      expect.anything()
    );
  });
});
