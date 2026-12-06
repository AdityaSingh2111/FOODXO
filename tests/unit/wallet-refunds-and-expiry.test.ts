// tests/unit/wallet-refunds-and-expiry.test.ts
// Unit tests covering voluntary instant wallet refunds, post-payout clawbacks, and capped AAL2 goodwill grants.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("Voluntary Instant Wallet Refunds & AAL2 Goodwill Credits", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("settles refund into non-expiring wallet credits with clawback while preserving original-source flow", async () => {
    const issueWalletRefundSpy = vi.fn().mockResolvedValue({
      walletTransactionId: "wtx-1",
      balanceAfterPaise: 30_000,
    });
    const razorpayRefundSpy = vi.fn();
    const clawbackSpy = vi.fn().mockResolvedValue(true);

    vi.doMock("@/server/auth/authorize", () => ({
      authorize: vi.fn().mockResolvedValue({ userId: "admin-1", roles: ["admin"], aal: "aal2" }),
    }));
    vi.doMock("@/server/security/rate-limit", () => ({ enforceActionRateLimit: vi.fn() }));
    vi.doMock("@/server/data/supabase/server", () => ({
      createServerSupabaseClient: vi.fn(() => ({})),
    }));
    vi.doMock("@/server/data/supabase/service", () => ({
      createServiceRoleClient: vi.fn(() => ({})),
    }));
    vi.doMock("@/server/domains/notifications/after-flush", () => ({
      scheduleAfterTask: (fn: () => void) => {
        void fn;
      },
    }));
    vi.doMock("@/server/integrations/payments/razorpay.adapter", () => ({
      createRazorpayRefund: razorpayRefundSpy,
    }));
    vi.doMock("@/server/data/repositories", () => ({
      getRefundTargetContext: vi.fn().mockResolvedValue({
        targetType: "order",
        targetId: "22222222-2222-4222-8222-222222222222",
        referenceNumber: "ORD-202",
        customerId: "cust-1",
        kitchenId: "kit-1",
        totalOrderOrSubPaise: 40_000,
        payment: {
          id: "pay-2",
          amount_paise: 40_000,
          payment_method: "razorpay",
          razorpay_payment_id: "pay_rzp_123",
          status: "verified",
        },
        existingRefunds: [],
      }),
      createPendingWalletRefundRow: vi.fn().mockResolvedValue({
        id: "ref-wallet-1",
        amount_paise: 20_000,
        status: "requested",
      }),
      issueInstantWalletRefundRpc: issueWalletRefundSpy,
      getSettledPayoutLink: vi.fn().mockResolvedValue({
        kitchenId: "kit-1",
        settledKitchenNetPaise: 30_000,
      }),
      tryAttachOpenBatchClawback: clawbackSpy,
      applyRazorpayRefundProcessedRpc: vi.fn(),
      insertAuditLog: vi.fn(),
      listUnifiedAdminRefundQueue: vi.fn(),
      updateRefundGatewayTracking: vi.fn(),
    }));

    const { executeAdminRefund } =
      await import("@/server/domains/payments/razorpay-refund.service");
    const outcome = await executeAdminRefund({
      targetType: "order",
      targetId: "22222222-2222-4222-8222-222222222222",
      amountPaise: 20_000,
      destination: "wallet_credits",
      reasonCode: "quality_issue",
      reasonNote: "Spilled gravy during transit",
    });

    expect(outcome).toMatchObject({
      rail: "wallet_credits",
      status: "processed",
      clawbackRecorded: true,
    });
    expect(razorpayRefundSpy).not.toHaveBeenCalled();
    expect(issueWalletRefundSpy).toHaveBeenCalledWith(expect.anything(), {
      refundId: "ref-wallet-1",
      actorId: "admin-1",
    });
    expect(clawbackSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ refundId: "ref-wallet-1", clawbackPaise: 15_000 })
    );
  });

  it("enforces maxGoodwillCreditPaise ceiling and credits promo bucket with expiry on valid grant", async () => {
    const creditRpcSpy = vi.fn().mockResolvedValue({
      transactionId: "tx-gw-1",
      balanceAfterPaise: 15_000,
      idempotentReplay: false,
    });
    const notifySpy = vi.fn();

    vi.doMock("@/server/auth/authorize", () => ({
      authorize: vi.fn().mockResolvedValue({ userId: "admin-1", roles: ["admin"], aal: "aal2" }),
    }));
    vi.doMock("@/server/data/supabase/service", () => ({
      createServiceRoleClient: vi.fn(() => ({})),
    }));
    vi.doMock("@/server/domains/operations/operations.service", () => ({
      getWalletRuntimeFlags: vi.fn().mockResolvedValue({
        walletEnabled: true,
        promoExpiryDays: 90,
        maxGoodwillCreditPaise: 50_000,
        referralRewardToWallet: true,
      }),
    }));
    vi.doMock("@/server/data/repositories", () => ({
      creditWalletRpc: creditRpcSpy,
      applyWalletToOrderRpc: vi.fn(),
      expireWalletPromoCreditsRpc: vi.fn(),
      getNextExpiringPromoAt: vi.fn(),
      getWalletAccountByUserId: vi.fn(),
      listWalletTransactionsByUserId: vi.fn(),
      releaseOrderWalletRpc: vi.fn(),
    }));
    vi.doMock("@/server/domains/notifications/notification-bus.service", () => ({
      tryDispatchNotification: notifySpy,
    }));

    const { issueAdminGoodwillCredit } = await import("@/server/domains/payments/wallet.service");

    await expect(
      issueAdminGoodwillCredit({
        customerId: "11111111-1111-4111-8111-111111111111",
        amountPaise: 60_000,
        reason: "Above cap grant",
      })
    ).rejects.toThrow("configured ceiling");

    const granted = await issueAdminGoodwillCredit({
      customerId: "11111111-1111-4111-8111-111111111111",
      amountPaise: 15_000,
      reason: "Delay apology credit",
    });

    expect(granted.amountPaise).toBe(15_000);
    expect(creditRpcSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        bucket: "promo",
        sourceType: "admin_goodwill",
        amountPaise: 15_000,
      })
    );
    expect(notifySpy).toHaveBeenCalledWith(
      expect.objectContaining({ actionUrl: "/wallet" }),
      expect.anything()
    );
  });

  it("subtracts prior walletReversedPaise from net wallet refund ceiling cleanly", async () => {
    vi.doMock("@/server/auth/authorize", () => ({
      authorize: vi.fn().mockResolvedValue({ userId: "admin-1", roles: ["admin"], aal: "aal2" }),
    }));
    vi.doMock("@/server/security/rate-limit", () => ({ enforceActionRateLimit: vi.fn() }));
    vi.doMock("@/server/data/supabase/server", () => ({
      createServerSupabaseClient: vi.fn(() => ({})),
    }));
    vi.doMock("@/server/data/supabase/service", () => ({
      createServiceRoleClient: vi.fn(() => ({})),
    }));
    vi.doMock("@/server/data/repositories", () => ({
      getRefundTargetContext: vi.fn().mockResolvedValue({
        targetType: "order",
        targetId: "22222222-2222-4222-8222-222222222222",
        referenceNumber: "ORD-203",
        customerId: "cust-1",
        kitchenId: "kit-1",
        totalOrderOrSubPaise: 40_000,
        walletReversedPaise: 20_000,
        payment: {
          id: "pay-3",
          amount_paise: 20_000,
          payment_method: "razorpay",
          razorpay_payment_id: "pay_rzp_3",
          status: "verified",
        },
        existingRefunds: [],
      }),
      listUnifiedAdminRefundQueue: vi.fn(),
    }));
    const { executeAdminRefund } =
      await import("@/server/domains/payments/razorpay-refund.service");
    await expect(
      executeAdminRefund({
        targetType: "order",
        targetId: "22222222-2222-4222-8222-222222222222",
        amountPaise: 25_000,
        destination: "wallet_credits",
        reasonCode: "other",
        reasonNote: "Exceeds remaining after reversal",
      })
    ).rejects.toMatchObject({ code: "REFUND_EXCEEDS_CAPTURED" });
  });
});
