// tests/unit/wallet-ledger-and-checkout.test.ts
// Unit tests covering FIFO wallet checkout split, 100%-credit instant settlement, auto-reversal,
// Razorpay net-payable gating, and non-withdrawable RBI closed-loop guardrails.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { calculateWalletCheckoutSplit } from "@/lib/domain/pricing.engine";
import { issueGoodwillCreditSchema } from "@/lib/validation";
import * as walletActions from "@/server/actions/wallet.actions";

describe("Wallet FIFO checkout split & RBI guardrails", () => {
  it("consumes expiring promo credits before non-expiring refund credits and leaves net payable", () => {
    const partial = calculateWalletCheckoutSplit({
      grandTotalPaise: 45_000,
      promoBalancePaise: 10_000,
      refundBalancePaise: 15_000,
      useCredits: true,
    });
    expect(partial).toEqual({
      walletAppliedPaise: 25_000,
      walletPromoAppliedPaise: 10_000,
      walletRefundAppliedPaise: 15_000,
      netPayablePaise: 20_000,
      coversFullOrder: false,
    });

    const full = calculateWalletCheckoutSplit({
      grandTotalPaise: 25_000,
      promoBalancePaise: 10_000,
      refundBalancePaise: 30_000,
      useCredits: true,
    });
    expect(full).toEqual({
      walletAppliedPaise: 25_000,
      walletPromoAppliedPaise: 10_000,
      walletRefundAppliedPaise: 15_000,
      netPayablePaise: 0,
      coversFullOrder: true,
    });

    const disabled = calculateWalletCheckoutSplit({
      grandTotalPaise: 25_000,
      promoBalancePaise: 10_000,
      refundBalancePaise: 30_000,
      useCredits: false,
    });
    expect(disabled.walletAppliedPaise).toBe(0);
    expect(disabled.netPayablePaise).toBe(25_000);
    expect(disabled.coversFullOrder).toBe(false);
  });

  it("enforces zero top-up, bank withdrawal, or P2P transfer APIs in migration and actions", () => {
    const sql = readFileSync(
      resolve(process.cwd(), "supabase/migrations/00021_credits_wallet_ledger_and_rpcs.sql"),
      "utf8"
    );
    expect(sql).not.toMatch(
      /CREATE OR REPLACE FUNCTION\s+public\.rpc_(add_money|top_up|withdraw|transfer)/i
    );
    expect(sql).toContain("guard_wallet_transactions_immutable");
    expect(sql).toContain("ON CONFLICT (idempotency_key)");

    expect(Object.keys(walletActions).sort()).toEqual([
      "getMyWalletPassbookAction",
      "issueAdminGoodwillCreditAction",
    ]);

    expect(
      issueGoodwillCreditSchema.safeParse({
        customerId: "11111111-1111-4111-8111-111111111111",
        amountPaise: 15_000,
        reason: "Late delivery compensation",
      }).success
    ).toBe(true);
  });
});

describe("Gateway net-payable deduction & pre-delivery auto-reversal", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("charges Razorpay only net_payable_paise after partial wallet deduction", async () => {
    const createRazorpayOrderSpy = vi.fn().mockResolvedValue({ id: "order_rzp_partial" });
    const attachSpy = vi.fn().mockResolvedValue({ id: "pay-1" });

    vi.doMock("@/server/auth/authorize", () => ({
      authorize: vi.fn().mockResolvedValue({ userId: "cust-1", fullName: "Riya" }),
    }));
    vi.doMock("@/server/data/supabase/server", () => ({
      createServerSupabaseClient: vi.fn().mockResolvedValue({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { email: "r@ex.com" } } }) },
      }),
    }));
    vi.doMock("@/server/data/supabase/service", () => ({
      createServiceRoleClient: vi.fn(() => ({})),
    }));
    vi.doMock("@/server/domains/operations/operations.service", () => ({
      getPaymentRuntimeFlags: vi
        .fn()
        .mockResolvedValue({ razorpayEnabled: true, manualUpiFallbackEnabled: true }),
    }));
    vi.doMock("@/config/app", () => ({ appConfig: { flags: { enableAutomatedGateway: true } } }));
    vi.doMock("@/config/env.client", () => ({
      getClientEnv: () => ({ NEXT_PUBLIC_RAZORPAY_KEY_ID: "rzp_test_123" }),
    }));
    vi.doMock("@/server/integrations/payments/razorpay.adapter", () => ({
      isRazorpayConfigured: () => true,
      createRazorpayOrder: createRazorpayOrderSpy,
    }));
    vi.doMock("@/server/data/repositories", () => ({
      getOrderByIdWithItems: vi.fn().mockResolvedValue({
        id: "22222222-2222-4222-8222-222222222222",
        order_number: "ORD-101",
        customer_id: "cust-1",
        status: "awaiting_payment",
        grand_total_paise: 50_000,
        wallet_applied_paise: 15_000,
      }),
      getPaymentByOrderId: vi.fn().mockResolvedValue({
        id: "pay-1",
        status: "initiated",
        razorpay_order_id: null,
      }),
      attachRazorpayOrderToOrderPayment: attachSpy,
    }));

    const { createGatewayOrderForExistingOrder } =
      await import("@/server/domains/payments/razorpay-checkout.service");
    const res = await createGatewayOrderForExistingOrder("22222222-2222-4222-8222-222222222222");

    expect(createRazorpayOrderSpy).toHaveBeenCalledWith(
      expect.objectContaining({ amountPaise: 35_000, receipt: "ORD-101" })
    );
    expect(res.amountPaise).toBe(35_000);
  });

  it("releases applied wallet credits automatically on cancel, reject, or expiry", async () => {
    const releaseWalletSpy = vi.fn().mockResolvedValue({ promoReturnedPaise: 10_000 });
    const releasePromoSpy = vi.fn().mockResolvedValue(true);
    const referralSpy = vi.fn().mockResolvedValue({ rewarded: false });

    vi.doMock("@/server/data/supabase/service", () => ({
      createServiceRoleClient: vi.fn(() => ({})),
    }));
    vi.doMock("@/server/data/repositories", () => ({
      releaseOrderPromoRpcRepo: releasePromoSpy,
      releaseOrderWalletRpc: releaseWalletSpy,
    }));
    vi.doMock("@/server/domains/identity/referrals.service", () => ({
      qualifyAndRewardReferralForOrder: referralSpy,
    }));

    const { runOrderLifecycleGrowthEffects } =
      await import("@/server/domains/orders/order-growth-effects");

    await runOrderLifecycleGrowthEffects({ orderId: "ord-cancel", toStatus: "cancelled" });
    await runOrderLifecycleGrowthEffects({ orderId: "ord-reject", toStatus: "rejected" });
    await runOrderLifecycleGrowthEffects({ orderId: "ord-exp", toStatus: "expired" });
    await runOrderLifecycleGrowthEffects({ orderId: "ord-deliv", toStatus: "delivered" });

    expect(releaseWalletSpy).toHaveBeenCalledTimes(3);
    expect(releaseWalletSpy).toHaveBeenCalledWith(expect.anything(), "ord-cancel");
    expect(releaseWalletSpy).toHaveBeenCalledWith(expect.anything(), "ord-reject");
    expect(releaseWalletSpy).toHaveBeenCalledWith(expect.anything(), "ord-exp");
    expect(referralSpy).toHaveBeenCalledWith("ord-deliv");
  });
});
