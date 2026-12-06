// tests/unit/razorpay-checkout-races.test.ts
// Regression tests for payment expiry gating, CAS gateway attachment, subscription UPI refunds, and reversal logging.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { buildKitchenPayoutComputedState } from "@/server/data/repositories/payouts.helpers";
import { attachRazorpayOrderToOrderPayment } from "@/server/data/repositories/razorpay.repo";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

describe("Checkout Races, Reversal Logging & Cancelled Subscription Payouts", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the concurrent winner razorpay_order_id when CAS loses the lock", async () => {
    const winnerRow = {
      id: "pay-1",
      status: "initiated",
      method_type: "gateway",
      payment_method: "razorpay",
      razorpay_order_id: "order_Winner",
    };
    const db = {
      from: vi.fn(() => ({
        update: () => ({
          eq: () => ({
            in: () => ({
              is: () => ({
                select: () => ({
                  maybeSingle: async () => ({ data: null, error: null }),
                }),
              }),
            }),
          }),
        }),
        select: () => ({
          eq: () => ({
            single: async () => ({ data: winnerRow, error: null }),
          }),
        }),
      })),
    } as unknown as TypedSupabaseClient;

    const result = await attachRazorpayOrderToOrderPayment(db, {
      paymentId: "pay-1",
      razorpayOrderId: "order_Loser",
    });
    expect(result.razorpay_order_id).toBe("order_Winner");
  });

  it("rejects checkout initiation when payment.expires_at has already elapsed", async () => {
    vi.doMock("@/server/auth/authorize", () => ({
      authorize: vi.fn().mockResolvedValue({ userId: "cust-1", fullName: "Asha" }),
    }));
    vi.doMock("@/server/data/supabase/server", () => ({
      createServerSupabaseClient: async () => ({}),
    }));
    vi.doMock("@/server/data/supabase/service", () => ({ createServiceRoleClient: () => ({}) }));
    vi.doMock("@/server/domains/operations/operations.service", () => ({
      getPaymentRuntimeFlags: vi
        .fn()
        .mockResolvedValue({ razorpayEnabled: true, manualUpiFallbackEnabled: true }),
    }));
    vi.doMock("@/config/app", () => ({ appConfig: { flags: { enableAutomatedGateway: true } } }));
    vi.doMock("@/config/env.client", () => ({
      getClientEnv: () => ({ NEXT_PUBLIC_RAZORPAY_KEY_ID: "rzp_test" }),
    }));
    vi.doMock("@/server/integrations/payments/razorpay.adapter", () => ({
      isRazorpayConfigured: () => true,
      createRazorpayOrder: vi.fn(),
    }));
    vi.doMock("@/server/data/repositories", () => ({
      getOrderByIdWithItems: vi.fn().mockResolvedValue({
        id: "11111111-1111-4111-8111-111111111111",
        order_number: "ORD-EXP",
        customer_id: "cust-1",
        status: "awaiting_payment",
        grand_total_paise: 30_000,
        wallet_applied_paise: 0,
      }),
      getPaymentByOrderId: vi.fn().mockResolvedValue({
        id: "pay-exp",
        status: "initiated",
        razorpay_order_id: null,
        expires_at: new Date(Date.now() - 60_000).toISOString(),
      }),
      attachRazorpayOrderToOrderPayment: vi.fn(),
    }));

    const { createGatewayOrderForExistingOrder } =
      await import("@/server/domains/payments/razorpay-checkout.service");
    await expect(
      createGatewayOrderForExistingOrder("11111111-1111-4111-8111-111111111111")
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION" });
  });

  it("nets refunds on unsettled cancelled subscriptions and preserves post-payout clawbacks", () => {
    const state = buildKitchenPayoutComputedState({
      kitchen: {
        id: "k1",
        display_name: "Kitchen",
        owner_profile_id: "chef1",
        commission_bps: 1500,
      },
      candidateOrders: [],
      candidateSubs: [
        {
          id: "sub-unsettled",
          subscription_number: "SUB-1",
          total_paise: 50_000,
          start_date: "2026-12-01",
          status: "cancelled",
        },
        {
          id: "sub-settled",
          subscription_number: "SUB-2",
          total_paise: 40_000,
          start_date: "2026-12-01",
          status: "cancelled",
        },
      ],
      verifiedOrderIds: new Set(),
      verifiedSubIds: new Set(["sub-unsettled", "sub-settled"]),
      settledOrdMap: new Map(),
      settledSubMap: new Map([["sub-settled", 34_000]]),
      absorbedRefundTags: new Set(),
      orderRefunds: [],
      subRefunds: [
        { id: "ref-1", subscription_id: "sub-unsettled", amount_paise: 30_000 },
        { id: "ref-2", subscription_id: "sub-settled", amount_paise: 20_000 },
      ],
      batches: [],
    });
    expect(state.subscriptions[0]?.totalPaise).toBe(20_000);
    expect(state.clawbacks).toEqual([
      { refundId: "ref-2", referenceLabel: "SUB-2", clawbackPaise: 17_000 },
    ]);
  });

  it("logs wallet reversal failures instead of swallowing silently", async () => {
    const writeSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    vi.doMock("@/server/data/supabase/service", () => ({ createServiceRoleClient: () => ({}) }));
    vi.doMock("@/server/data/repositories", () => ({
      releaseOrderWalletRpc: vi.fn().mockRejectedValue(new Error("rpc timeout")),
    }));
    const { runOrderWalletReversalIfApplicable } =
      await import("@/server/domains/orders/order-wallet-reversal");
    await runOrderWalletReversalIfApplicable({ orderId: "ord-fail", toStatus: "cancelled" });
    expect(writeSpy).toHaveBeenCalledWith(expect.stringContaining("order_wallet_reversal_failed"));
  });
});
