// tests/unit/razorpay-verify-races.test.ts
// Regression tests for webhook-before-callback idempotency, strict order_id binding, and HTTP 202 authorized status.

import { createHmac } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  ssr: vi.fn(),
  svc: vi.fn(),
  fetchPay: vi.fn(),
  rpc: vi.fn(),
  failSpy: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/authorize", () => ({ authorize: h.auth }));
vi.mock("@/server/data/supabase/server", () => ({ createServerSupabaseClient: h.ssr }));
vi.mock("@/server/data/supabase/service", () => ({ createServiceRoleClient: h.svc }));
vi.mock("@/server/integrations/payments/razorpay.adapter", () => ({
  isRazorpayConfigured: () => true,
  fetchRazorpayPaymentById: h.fetchPay,
}));

import { POST as verifyPost } from "@/app/api/payments/razorpay/verify/route";
import { resetInMemoryRateLimitStore } from "@/server/security/rate-limit";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const sign = (ord: string, pay: string) =>
  createHmac("sha256", "rzp_secret_race").update(`${ord}|${pay}`, "utf8").digest("hex");

const makeReq = (orderId: string, paymentId: string) =>
  new Request("https://app.test/api/payments/razorpay/verify", {
    method: "POST",
    headers: { origin: "https://app.test" },
    body: JSON.stringify({
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: sign(orderId, paymentId),
    }),
  });

describe("Razorpay Verify Race Conditions & Authorized Settlement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimitStore();
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_1");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "rzp_secret_race");
    h.auth.mockResolvedValue({
      userId: "cust-1",
      fullName: "Asha",
      roles: ["customer"],
      aal: "aal1",
    });
  });

  afterEach(() => vi.unstubAllEnvs());

  it("short-circuits idempotently when webhook already finalized order to placed", async () => {
    const db = {
      from: vi.fn((t: string) => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data:
                t === "payments"
                  ? {
                      id: "pay-1",
                      order_id: "ord-1",
                      subscription_id: null,
                      status: "verified",
                      amount_paise: 50_000,
                      razorpay_order_id: "order_Test1",
                      razorpay_payment_id: "pay_WebhookFirst",
                    }
                  : {
                      id: "ord-1",
                      customer_id: "cust-1",
                      status: "placed",
                      grand_total_paise: 50_000,
                      wallet_applied_paise: 0,
                      order_items: [],
                    },
              error: null,
            }),
          }),
        }),
      })),
    } as unknown as TypedSupabaseClient;
    h.ssr.mockResolvedValue(db);
    h.svc.mockReturnValue(db);

    const res = await verifyPost(makeReq("order_Test1", "pay_WebhookFirst"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, verified: true, alreadyProcessed: true });
    expect(h.fetchPay).not.toHaveBeenCalled();
  });

  it("rejects missing gatewayPayment.order_id and returns HTTP 202 pendingCapture on authorized", async () => {
    const db = {
      from: vi.fn((t: string) => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data:
                t === "payments"
                  ? {
                      id: "pay-1",
                      order_id: "ord-1",
                      subscription_id: null,
                      status: "initiated",
                      amount_paise: 50_000,
                      razorpay_order_id: "order_Test1",
                      razorpay_payment_id: null,
                    }
                  : {
                      id: "ord-1",
                      customer_id: "cust-1",
                      status: "awaiting_payment",
                      grand_total_paise: 50_000,
                      wallet_applied_paise: 0,
                      order_items: [],
                    },
              error: null,
            }),
          }),
        }),
        update: () => {
          h.failSpy();
          return { eq: () => ({ in: async () => ({ error: null }) }) };
        },
      })),
      rpc: h.rpc,
    } as unknown as TypedSupabaseClient;
    h.ssr.mockResolvedValue(db);
    h.svc.mockReturnValue(db);

    h.fetchPay.mockResolvedValueOnce({
      id: "pay_NoOrd",
      order_id: null,
      status: "captured",
      amount: 50_000,
      currency: "INR",
    });
    expect((await verifyPost(makeReq("order_Test1", "pay_NoOrd"))).status).toBe(400);

    h.fetchPay.mockResolvedValueOnce({
      id: "pay_AuthOnly",
      order_id: "order_Test1",
      status: "authorized",
      amount: 50_000,
      currency: "INR",
    });
    const authRes = await verifyPost(makeReq("order_Test1", "pay_AuthOnly"));
    expect(authRes.status).toBe(202);
    expect(await authRes.json()).toMatchObject({ ok: true, verified: false, pendingCapture: true });
    expect(h.failSpy).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });
});
