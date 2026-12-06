// tests/unit/refund-hardening.test.ts
// Regression tests for 2x wallet-reversal guard, orphaned processed repair, Manual UPI sub cancels, and SLA actor safety.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const ORDER_ID = "22222222-2222-4222-8222-222222222222";
const SUB_ID = "33333333-3333-4333-8333-333333333333";
const REFUND_ID = "44444444-4444-4444-8444-444444444444";

describe("Refund & SLA Hardening", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("blocks 2x refund after wallet_order_reversal and repairs orphaned approved/processed refunds", async () => {
    const getCtxMock = vi.fn();
    const applyRpcMock = vi.fn();
    const attachClawbackMock = vi.fn().mockResolvedValue(true);

    vi.doMock("@/server/auth/authorize", () => ({
      authorize: vi.fn().mockResolvedValue({ userId: ADMIN_ID, roles: ["admin"], aal: "aal2" }),
    }));
    vi.doMock("@/server/security/rate-limit", () => ({ enforceActionRateLimit: vi.fn() }));
    vi.doMock("@/server/data/supabase/server", () => ({
      createServerSupabaseClient: async () => ({}),
    }));
    vi.doMock("@/server/data/supabase/service", () => ({ createServiceRoleClient: () => ({}) }));
    vi.doMock("@/server/domains/notifications/after-flush", () => ({
      scheduleAfterTask: (fn: () => Promise<void>) => void fn(),
    }));
    vi.doMock("@/server/domains/payments/razorpay-notifications", () => ({
      notifyRazorpayRefundProcessed: vi.fn(),
    }));
    vi.doMock("@/server/data/repositories", () => ({
      applyRazorpayRefundProcessedRpc: applyRpcMock,
      getRefundTargetContext: getCtxMock,
      getSettledPayoutLink: vi.fn().mockResolvedValue({
        kitchenId: "k1",
        settledKitchenNetPaise: 42500,
      }),
      listUnifiedAdminRefundQueue: vi.fn(),
      tryAttachOpenBatchClawback: attachClawbackMock,
    }));

    const { executeAdminRefund } =
      await import("@/server/domains/payments/razorpay-refund.service");

    // 1. Wallet reversed 20000 of 50000, cash 30000 already refunded -> 0 capacity left.
    getCtxMock.mockResolvedValueOnce({
      targetType: "order",
      targetId: ORDER_ID,
      referenceNumber: "ORD-3",
      customerId: "cust-3",
      kitchenId: "k1",
      totalOrderOrSubPaise: 50000,
      walletReversedPaise: 20000,
      payment: {
        id: "pay-3",
        payment_method: "razorpay",
        razorpay_payment_id: "pay_Rzp3",
        amount_paise: 30000,
      },
      existingRefunds: [{ id: "ref-prev", status: "processed", amount_paise: 30000 }],
    });
    await expect(
      executeAdminRefund({
        targetType: "order",
        targetId: ORDER_ID,
        destination: "wallet_credits",
        amountPaise: 5000,
        reasonCode: "other",
        reasonNote: "Blocked double refund",
      })
    ).rejects.toMatchObject({ code: "REFUND_EXCEEDS_CAPTURED" });

    // 2. Orphaned approved row + wallet-split clawback denominator uses totalOrderOrSubPaise (50000).
    getCtxMock.mockResolvedValueOnce({
      targetType: "order",
      targetId: ORDER_ID,
      referenceNumber: "ORD-4",
      customerId: "cust-4",
      kitchenId: "k1",
      totalOrderOrSubPaise: 50000,
      walletReversedPaise: 0,
      payment: {
        id: "pay-4",
        payment_method: "razorpay",
        razorpay_payment_id: "pay_Rzp4",
        amount_paise: 30000,
      },
      existingRefunds: [
        {
          id: REFUND_ID,
          status: "approved",
          amount_paise: 25000,
          provider_refund_id: "rfnd_Orphan",
          provider_refund_status: "processed",
        },
      ],
    });
    applyRpcMock.mockResolvedValueOnce({
      applied: true,
      refundId: REFUND_ID,
      status: "processed",
      targetType: "order",
      targetId: ORDER_ID,
      customerId: "cust-4",
      amountPaise: 25000,
    });
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const repaired = await executeAdminRefund({
      refundId: REFUND_ID,
      targetType: "order",
      targetId: ORDER_ID,
    });
    expect(repaired.status).toBe("processed");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(attachClawbackMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ clawbackPaise: 21250 })
    );
  });

  it("queues Manual UPI refund on subscription cancel and avoids customer_id approved_by on SLA", async () => {
    const createSubReqMock = vi.fn().mockResolvedValue({ id: "ref-sub-upi", status: "requested" });
    const createReqMock = vi.fn().mockResolvedValue({ id: "ref-sla-req", amount_paise: 25000 });
    const approveSpy = vi.fn();

    vi.doMock("@/server/auth/authorize", () => ({
      authorize: vi.fn().mockResolvedValue({ userId: ADMIN_ID, roles: ["admin"], aal: "aal2" }),
    }));
    vi.doMock("@/server/data/supabase/server", () => ({
      createServerSupabaseClient: async () => ({}),
    }));
    vi.doMock("@/server/data/supabase/service", () => ({ createServiceRoleClient: () => ({}) }));
    vi.doMock("@/server/domains/operations/admin-ops.service", () => ({
      cancelSubscriptionWithRefund: vi.fn().mockResolvedValue({
        subscription_id: SUB_ID,
        subscription_number: "SUB-UPI-1",
        refund_paise: 45000,
      }),
    }));
    vi.doMock("@/server/data/repositories", () => ({
      createRequestedSubscriptionRefundRow: createSubReqMock,
      getRefundTargetContext: vi.fn().mockResolvedValue({
        targetType: "subscription",
        targetId: SUB_ID,
        referenceNumber: "SUB-UPI-1",
        customerId: "cust-sub-1",
        kitchenId: "k1",
        totalOrderOrSubPaise: 60000,
        payment: {
          id: "pay-upi-1",
          payment_method: "manual_upi",
          razorpay_payment_id: null,
          amount_paise: 60000,
        },
        existingRefunds: [],
      }),
      listActiveAdminUserIds: vi.fn().mockResolvedValue([]),
      createAndApproveRefundRow: approveSpy,
      createRequestedRefundRowRepo: createReqMock,
      updateRefundGatewayTracking: vi.fn(),
      applyRazorpayRefundProcessedRpc: vi.fn(),
    }));
    vi.doMock("@/server/integrations/payments/razorpay-refund.adapter", () => ({
      createRazorpayRefund: vi.fn().mockResolvedValue({
        id: "rfnd_NoAdmin",
        amount: 25000,
        currency: "INR",
        status: "pending",
      }),
    }));

    const { cancelSubscriptionWithAutoRefund } =
      await import("@/server/orchestrators/razorpay-refund.orchestrator");
    const cancelled = await cancelSubscriptionWithAutoRefund({
      subscriptionId: SUB_ID,
      mode: "mid_plan_customer",
      note: "Customer requested pro-rata cancellation",
      destination: "original_source",
    });
    expect(cancelled.gatewayRefund).toEqual({
      refundId: "ref-sub-upi",
      providerRefundId: null,
      status: "requested",
    });
    expect(createSubReqMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ idempotencyKey: `sub-cancel-upi-${SUB_ID}` })
    );

    const { routeSlaTimeoutRefund } =
      await import("@/server/domains/operations/sla-enforcer.helpers");
    const repo = await import("@/server/data/repositories");
    vi.mocked(repo.getRefundTargetContext).mockResolvedValueOnce({
      targetType: "order",
      targetId: ORDER_ID,
      referenceNumber: "ORD-SLA",
      customerId: "cust-only",
      kitchenId: "k1",
      totalOrderOrSubPaise: 25000,
      payment: {
        id: "pay-sla",
        payment_method: "razorpay",
        razorpay_payment_id: "pay_RzpSla",
        amount_paise: 25000,
      } as never,
      existingRefunds: [],
    });
    await routeSlaTimeoutRefund({} as never, {
      id: ORDER_ID,
      order_number: "ORD-SLA",
      customer_id: "cust-only",
      kitchen_id: "k1",
      placed_at: null,
      created_at: "2026-12-01T00:00:00Z",
      chef_sla_escalated_at: null,
      kitchens: null,
    });
    expect(approveSpy).not.toHaveBeenCalled();
    expect(createReqMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ requestedBy: "cust-only" })
    );
  });
});
