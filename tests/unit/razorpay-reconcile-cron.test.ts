// tests/unit/razorpay-reconcile-cron.test.ts
// Unit tests for /api/cron/reconcile-payments auth & missed capture recovery + /api/payments/razorpay/verify guards.

import { createHmac } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  authorizeMock,
  createServerSupabaseClientMock,
  createServiceRoleClientMock,
  dispatchNotificationMock,
  fetchOrderPaymentsMock,
  fetchPaymentByIdMock,
  getKitchenOwnerMock,
  scheduleAfterTaskMock,
} = vi.hoisted(() => ({
  authorizeMock: vi.fn(),
  createServerSupabaseClientMock: vi.fn(),
  createServiceRoleClientMock: vi.fn(),
  dispatchNotificationMock: vi.fn().mockResolvedValue({ inAppWritten: true, emailQueued: true }),
  fetchOrderPaymentsMock: vi.fn(),
  fetchPaymentByIdMock: vi.fn(),
  getKitchenOwnerMock: vi.fn().mockResolvedValue({ ownerProfileId: "chef-owner-1" }),
  scheduleAfterTaskMock: vi.fn((fn: () => Promise<void>) => {
    void fn();
  }),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));
vi.mock("@/server/data/supabase/server", () => ({
  createServerSupabaseClient: createServerSupabaseClientMock,
}));
vi.mock("@/server/data/supabase/service", () => ({
  createServiceRoleClient: createServiceRoleClientMock,
}));
vi.mock("@/server/domains/notifications/after-flush", () => ({
  scheduleAfterTask: scheduleAfterTaskMock,
}));
vi.mock("@/server/domains/notifications/notification-bus.service", () => ({
  dispatchToActiveAdmins: vi.fn().mockResolvedValue(1),
  tryDispatchAdminAlert: vi.fn().mockResolvedValue(1),
  tryDispatchNotification: dispatchNotificationMock,
}));
vi.mock("@/server/data/repositories/kitchens.repo", () => ({
  getKitchenOwnerProfileId: getKitchenOwnerMock,
}));
vi.mock("@/server/integrations/payments/razorpay.adapter", () => ({
  isRazorpayConfigured: () =>
    Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
  fetchRazorpayOrderPayments: fetchOrderPaymentsMock,
  fetchRazorpayPaymentById: fetchPaymentByIdMock,
}));

import { POST as reconcileCronPost } from "@/app/api/cron/reconcile-payments/route";
import { POST as verifyPaymentPost } from "@/app/api/payments/razorpay/verify/route";
import { resetInMemoryRateLimitStore } from "@/server/security/rate-limit";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

function createMockClients(ownerId = "cust-1") {
  const client = {
    from: vi.fn((table: string) => {
      if (table === "payments") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: "pay-db-1",
                  order_id: "ord-1",
                  subscription_id: null,
                  status: "initiated",
                  amount_paise: 42000,
                  razorpay_order_id: "order_Missed1",
                  razorpay_payment_id: null,
                },
                error: null,
              }),
              in: () => {
                let notCol = "";
                const chain = {
                  not: (col: string) => {
                    if (col === "order_id" || col === "subscription_id") notCol = col;
                    return chain;
                  },
                  gte: () => chain,
                  lte: () => chain,
                  order: () => chain,
                  limit: async () => ({
                    data:
                      notCol === "subscription_id"
                        ? []
                        : [
                            {
                              id: "pay-db-1",
                              razorpay_order_id: "order_Missed1",
                              amount_paise: 42000,
                            },
                          ],
                    error: null,
                  }),
                };
                return chain;
              },
            }),
          }),
        };
      }
      if (table === "orders") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: "ord-1", customer_id: ownerId, order_items: [] },
                error: null,
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    }),
    rpc: vi.fn(async () => ({
      data: {
        applied: true,
        alreadyProcessed: false,
        paymentId: "pay-db-1",
        targetType: "order",
        targetId: "ord-1",
        orderNumber: "ORD-20261203-0009",
        invoiceNumber: "FY26-0009",
        kitchenId: "kit-1",
        customerId: ownerId,
        journalId: "jrn-1",
      },
      error: null,
    })),
  };
  return client as unknown as TypedSupabaseClient;
}

describe("Razorpay 15-Min Reconciliation Cron & /api/payments/razorpay/verify", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimitStore();
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_1");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "rzp_secret_1");
    vi.stubEnv("CRON_SECRET", "cron_secret_xyz");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("enforces Bearer CRON_SECRET and settles missed captured payments cleanly", async () => {
    const unauth = await reconcileCronPost(
      new Request("https://app.test/api/cron/reconcile-payments", { method: "POST" })
    );
    expect(unauth.status).toBe(401);

    const db = createMockClients();
    createServiceRoleClientMock.mockReturnValue(db);
    fetchOrderPaymentsMock.mockResolvedValueOnce([
      {
        id: "pay_Recovered1",
        status: "captured",
        amount: 42000,
        currency: "INR",
        fee: 950,
        tax: 171,
      },
    ]);

    const okRes = await reconcileCronPost(
      new Request("https://app.test/api/cron/reconcile-payments", {
        method: "POST",
        headers: { Authorization: "Bearer cron_secret_xyz" },
      })
    );
    expect(okRes.status).toBe(200);
    const json = (await okRes.json()) as { ok: boolean; checked: number; reconciled: number };
    expect(json).toMatchObject({ ok: true, checked: 1, reconciled: 1 });
    expect(dispatchNotificationMock).toHaveBeenCalledTimes(2);
  });

  it("protects POST /api/payments/razorpay/verify with same-origin, HMAC signature & ownership checks", async () => {
    const db = createMockClients("cust-1");
    createServerSupabaseClientMock.mockResolvedValue(db);
    createServiceRoleClientMock.mockReturnValue(db);
    authorizeMock.mockResolvedValue({
      userId: "cust-1",
      fullName: "Asha",
      roles: ["customer"],
      aal: "aal1",
    });

    const crossOrigin = await verifyPaymentPost(
      new Request("https://app.test/api/payments/razorpay/verify", {
        method: "POST",
        headers: { origin: "https://evil.example" },
        body: "{}",
      })
    );
    expect(crossOrigin.status).toBe(403);

    const badSig = await verifyPaymentPost(
      new Request("https://app.test/api/payments/razorpay/verify", {
        method: "POST",
        headers: { origin: "https://app.test" },
        body: JSON.stringify({
          razorpayOrderId: "order_Missed1",
          razorpayPaymentId: "pay_Verified1",
          razorpaySignature: "0123456789abcdef0123456789abcdef",
        }),
      })
    );
    expect(badSig.status).toBe(403);

    const sig = createHmac("sha256", "rzp_secret_1")
      .update("order_Missed1|pay_Verified1", "utf8")
      .digest("hex");
    fetchPaymentByIdMock.mockResolvedValueOnce({
      id: "pay_Verified1",
      order_id: "order_Missed1",
      status: "captured",
      amount: 42000,
      currency: "INR",
      fee: 800,
      tax: 144,
    });

    const validRes = await verifyPaymentPost(
      new Request("https://app.test/api/payments/razorpay/verify", {
        method: "POST",
        headers: { origin: "https://app.test" },
        body: JSON.stringify({
          razorpayOrderId: "order_Missed1",
          razorpayPaymentId: "pay_Verified1",
          razorpaySignature: sig,
        }),
      })
    );
    expect(validRes.status).toBe(200);
    const body = (await validRes.json()) as { ok: boolean; verified: boolean; redirectUrl: string };
    expect(body).toMatchObject({ ok: true, verified: true, redirectUrl: "/orders/ord-1" });
    expect(dispatchNotificationMock).toHaveBeenCalledTimes(2);
  });
});
