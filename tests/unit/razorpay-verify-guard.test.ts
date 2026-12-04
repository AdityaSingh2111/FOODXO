// tests/unit/razorpay-verify-guard.test.ts
// Regression tests verifying strict signature + live Razorpay capture enforcement for orders & subscriptions.

import { createHmac } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  ssr: vi.fn(),
  svc: vi.fn(),
  notify: vi.fn().mockResolvedValue({ inAppWritten: true, emailQueued: true }),
  fetchPay: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/authorize", () => ({ authorize: h.auth }));
vi.mock("@/server/data/supabase/server", () => ({ createServerSupabaseClient: h.ssr }));
vi.mock("@/server/data/supabase/service", () => ({ createServiceRoleClient: h.svc }));
vi.mock("@/server/domains/notifications/after-flush", () => ({
  scheduleAfterTask: (fn: () => Promise<void>) => void fn(),
}));
vi.mock("@/server/domains/notifications/notification-bus.service", () => ({
  tryDispatchNotification: h.notify,
}));
vi.mock("@/server/data/repositories/kitchens.repo", () => ({
  getKitchenOwnerProfileId: vi.fn().mockResolvedValue({ ownerProfileId: "chef-1" }),
}));
vi.mock("@/server/integrations/payments/razorpay.adapter", () => ({
  isRazorpayConfigured: () => true,
  fetchRazorpayPaymentById: h.fetchPay,
}));

import { POST as verifyPost } from "@/app/api/payments/razorpay/verify/route";
import { resetInMemoryRateLimitStore } from "@/server/security/rate-limit";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

function mockDb(kind: "order" | "subscription"): TypedSupabaseClient {
  const rows: Record<string, unknown> = {
    payments: {
      id: "pay-1",
      order_id: kind === "order" ? "ord-1" : null,
      subscription_id: kind === "subscription" ? "sub-1" : null,
      status: "initiated",
      amount_paise: 50_000,
      razorpay_order_id: "order_Test1",
      razorpay_payment_id: null,
    },
    orders: {
      id: "ord-1",
      customer_id: "cust-1",
      status: "awaiting_payment",
      grand_total_paise: 50_000,
      wallet_applied_paise: 0,
      order_items: [],
    },
    tiffin_subscriptions: {
      id: "sub-1",
      customer_id: "cust-1",
      status: "awaiting_payment",
      total_paise: 50_000,
    },
  };
  return {
    from: vi.fn((table: string) => {
      if (table === "subscription_meal_days")
        return {
          select: () => ({ eq: () => ({ order: async () => ({ data: [], error: null }) }) }),
        };
      return {
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: rows[table] ?? null, error: null }) }),
        }),
        update: () => ({ eq: () => ({ in: async () => ({ error: null }) }) }),
      };
    }),
    rpc: h.rpc,
  } as unknown as TypedSupabaseClient;
}

const setup = (kind: "order" | "subscription") => {
  const db = mockDb(kind);
  h.ssr.mockResolvedValue(db);
  h.svc.mockReturnValue(db);
  return db;
};

const makeReq = (orderId: string, paymentId: string, signature?: string) =>
  new Request("https://app.test/api/payments/razorpay/verify", {
    method: "POST",
    headers: { origin: "https://app.test" },
    body: JSON.stringify({
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      ...(signature ? { razorpaySignature: signature } : {}),
    }),
  });

const sign = (ord: string, pay: string) =>
  createHmac("sha256", "rzp_secret_guard").update(`${ord}|${pay}`, "utf8").digest("hex");

describe("Razorpay Verify Capture & Signature Guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimitStore();
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_1");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "rzp_secret_guard");
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "whsec_guard");
    h.auth.mockResolvedValue({
      userId: "cust-1",
      fullName: "Asha",
      roles: ["customer"],
      aal: "aal1",
    });
    h.rpc.mockResolvedValue({
      data: {
        applied: true,
        alreadyProcessed: false,
        paymentId: "pay-1",
        targetType: "subscription",
        targetId: "sub-1",
        customerId: "cust-1",
      },
      error: null,
    });
  });

  afterEach(() => vi.unstubAllEnvs());

  it("rejects missing (400) and forged (403) signatures without invoking settlement RPC", async () => {
    const db = mockDb("order");
    h.ssr.mockResolvedValue(db);
    h.svc.mockReturnValue(db);

    expect((await verifyPost(makeReq("order_Test1", "pay_Test1"))).status).toBe(400);
    expect(
      (await verifyPost(makeReq("order_Test1", "pay_Test1", "0123456789abcdef0123456789abcdef")))
        .status
    ).toBe(403);
    expect(h.fetchPay).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it.each(["failed", "created", "refunded"] as const)(
    "rejects Razorpay status '%s' with HTTP 402 leaving order & subscription awaiting_payment",
    async (badStatus) => {
      setup(badStatus === "created" ? "subscription" : "order");
      h.fetchPay.mockResolvedValueOnce({
        id: "pay_Bad1",
        order_id: "order_Test1",
        status: badStatus,
        amount: 50_000,
        currency: "INR",
      });

      const res = await verifyPost(
        makeReq("order_Test1", "pay_Bad1", sign("order_Test1", "pay_Bad1"))
      );
      expect(res.status).toBe(402);
      expect(h.rpc).not.toHaveBeenCalled();
    }
  );

  it("settles order/subscription only when HMAC matches AND Razorpay API returns captured", async () => {
    setup("subscription");
    h.fetchPay.mockResolvedValueOnce({
      id: "pay_CapSub",
      order_id: "order_Test1",
      status: "captured",
      amount: 50_000,
      currency: "INR",
      fee: 1000,
      tax: 180,
    });
    const res = await verifyPost(
      makeReq("order_Test1", "pay_CapSub", sign("order_Test1", "pay_CapSub"))
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      verified: true,
      alreadyProcessed: false,
      redirectUrl: "/subscriptions/sub-1",
    });
    expect(h.rpc).toHaveBeenCalledWith(
      "apply_razorpay_payment_verified",
      expect.objectContaining({
        p_razorpay_order_id: "order_Test1",
        p_razorpay_payment_id: "pay_CapSub",
        p_amount_paise: 50_000,
      })
    );
  });
});
