// tests/unit/razorpay-refunds-and-payouts.test.ts
// Unit tests covering Razorpay Refunds API, Manual UPI branching, and post-payout clawbacks.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  authorizeMock,
  manageManualRefundMock,
  applyRefundRpcMock,
  notifyRefundMock,
  notifyProcessedMock,
  insertAuditLogMock,
  getContextMock,
  getSettledLinkMock,
  attachClawbackMock,
  claimGatewayMock,
  reloadRefundMock,
  updateGatewayMock,
} = vi.hoisted(() => ({
  authorizeMock: vi.fn(),
  manageManualRefundMock: vi.fn(),
  applyRefundRpcMock: vi.fn(),
  notifyRefundMock: vi.fn().mockResolvedValue(undefined),
  notifyProcessedMock: vi.fn().mockResolvedValue(undefined),
  insertAuditLogMock: vi.fn().mockResolvedValue({ id: "audit-1" }),
  getContextMock: vi.fn(),
  getSettledLinkMock: vi.fn(),
  attachClawbackMock: vi.fn().mockResolvedValue(true),
  claimGatewayMock: vi.fn(),
  reloadRefundMock: vi.fn(),
  updateGatewayMock: vi.fn().mockResolvedValue({}),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));
vi.mock("@/server/security/rate-limit", () => ({ enforceActionRateLimit: vi.fn() }));
vi.mock("@/server/data/supabase/server", () => ({ createServerSupabaseClient: async () => ({}) }));
vi.mock("@/server/data/supabase/service", () => ({ createServiceRoleClient: () => ({}) }));
vi.mock("@/server/domains/notifications/after-flush", () => ({
  scheduleAfterTask: (fn: () => Promise<void>) => void fn(),
}));
vi.mock("@/server/domains/payments/payment-notifications", () => ({
  notifyRefundTransition: notifyRefundMock,
}));
vi.mock("@/server/domains/payments/razorpay-notifications", () => ({
  notifyRazorpayRefundProcessed: notifyProcessedMock,
}));
vi.mock("@/server/data/repositories", () => ({
  applyRazorpayRefundProcessedRpc: applyRefundRpcMock,
  claimGatewayRefundAttempt: claimGatewayMock,
  createAndApproveRefundRow: vi.fn(),
  getOrderWalletReversedPaise: vi.fn().mockResolvedValue(0),
  getRefundTargetContext: getContextMock,
  getSettledPayoutLink: getSettledLinkMock,
  insertAuditLog: insertAuditLogMock,
  listUnifiedAdminRefundQueue: vi.fn().mockResolvedValue([]),
  manageManualRefund: manageManualRefundMock,
  reloadRefundById: reloadRefundMock,
  tryAttachOpenBatchClawback: attachClawbackMock,
  updateRefundGatewayTracking: updateGatewayMock,
}));

import { executeAdminRefund } from "@/server/domains/payments/razorpay-refund.service";

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const ORDER_ID = "22222222-2222-4222-8222-222222222222";
const REFUND_ID = "33333333-3333-4333-8333-333333333333";
const KITCHEN_ID = "44444444-4444-4444-8444-444444444444";
const PAYOUT_ID = "55555555-5555-4555-8555-555555555555";

describe("Razorpay Automated Refunds & Post-Payout Clawbacks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authorizeMock.mockResolvedValue({ userId: ADMIN_ID, roles: ["admin"], aal: "aal2" });
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_key");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "rzp_test_sec");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("calls Razorpay Refunds API, persists rfnd_..., records post-payout clawback, and notifies", async () => {
    getContextMock.mockResolvedValue({
      targetType: "order",
      targetId: ORDER_ID,
      referenceNumber: "ORD-20261203-01",
      customerId: "cust-1",
      kitchenId: KITCHEN_ID,
      totalOrderOrSubPaise: 50000,
      payment: {
        id: "pay-1",
        payment_method: "razorpay",
        razorpay_payment_id: "pay_Rzp1",
        amount_paise: 50000,
      },
      existingRefunds: [
        {
          id: REFUND_ID,
          status: "approved",
          amount_paise: 25000,
          reason_code: "other",
          reason_note: "Partial",
          provider_refund_id: null,
          provider_refund_status: null,
          idempotency_key: "idk-1",
        },
      ],
    });
    getSettledLinkMock.mockResolvedValue({
      payoutId: PAYOUT_ID,
      payoutStatus: "paid",
      kitchenId: KITCHEN_ID,
      settledKitchenNetPaise: 42500,
    });
    claimGatewayMock.mockImplementation(async (_svc: unknown, id: string) => ({
      id,
      status: "approved",
      amount_paise: 25000,
      provider_refund_id: null,
      provider_refund_status: "initiating",
    }));
    applyRefundRpcMock.mockResolvedValue({
      applied: true,
      refundId: REFUND_ID,
      status: "processed",
      targetType: "order",
      targetId: ORDER_ID,
      customerId: "cust-1",
      amountPaise: 25000,
    });
    const fetchSpy = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: "rfnd_Live123",
          amount: 25000,
          currency: "INR",
          status: "processed",
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", fetchSpy);

    const res = await executeAdminRefund({
      refundId: REFUND_ID,
      targetType: "order",
      targetId: ORDER_ID,
    });
    expect(res).toMatchObject({
      rail: "razorpay",
      providerRefundId: "rfnd_Live123",
      clawbackRecorded: true,
      status: "processed",
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://api.razorpay.com/v1/payments/pay_Rzp1/refund",
      expect.objectContaining({ method: "POST" })
    );
    expect(attachClawbackMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ refundId: REFUND_ID, clawbackPaise: 21250 })
    );
    expect(notifyProcessedMock).toHaveBeenCalledTimes(1);
    expect(updateGatewayMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ providerRefundId: "rfnd_Live123", providerRefundStatus: "pending" })
    );
    expect(insertAuditLogMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: "admin.refund.executed" })
    );
  });

  it("blocks cumulative over-refund and preserves Manual UPI rail branching cleanly", async () => {
    getContextMock.mockResolvedValue({
      targetType: "order",
      targetId: ORDER_ID,
      referenceNumber: "ORD-2",
      customerId: "cust-2",
      kitchenId: KITCHEN_ID,
      totalOrderOrSubPaise: 40000,
      payment: {
        id: "pay-2",
        payment_method: "manual_upi",
        razorpay_payment_id: null,
        amount_paise: 40000,
      },
      existingRefunds: [{ id: REFUND_ID, status: "processed", amount_paise: 30000 }],
    });
    await expect(
      executeAdminRefund({ targetType: "order", targetId: ORDER_ID, amountPaise: 15000 })
    ).rejects.toMatchObject({ code: "REFUND_EXCEEDS_CAPTURED" });

    getSettledLinkMock.mockResolvedValue(null);
    manageManualRefundMock
      .mockResolvedValueOnce({
        refund_id: REFUND_ID,
        order_id: ORDER_ID,
        payment_id: "pay-2",
        status: "requested",
        amount_paise: 10000,
        journal_id: null,
      })
      .mockResolvedValueOnce({
        refund_id: REFUND_ID,
        order_id: ORDER_ID,
        payment_id: "pay-2",
        status: "approved",
        amount_paise: 10000,
        journal_id: "j1",
      })
      .mockResolvedValueOnce({
        refund_id: REFUND_ID,
        order_id: ORDER_ID,
        payment_id: "pay-2",
        status: "processed",
        amount_paise: 10000,
        journal_id: "j2",
      });

    const manualRes = await executeAdminRefund({
      targetType: "order",
      targetId: ORDER_ID,
      amountPaise: 10000,
      externalRefundReference: "UTR99887766",
    });
    expect(manualRes).toMatchObject({ rail: "manual_upi", status: "processed" });
    expect(notifyRefundMock).toHaveBeenCalledWith(expect.objectContaining({ action: "processed" }));
  });
});
