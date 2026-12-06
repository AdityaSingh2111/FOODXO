// tests/unit/razorpay-webhook-and-reconcile.test.ts
// Unit tests for raw-body Razorpay HMAC-SHA256 webhooks, idempotent dedupe, and dead-lettering.

import { createHmac } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  createServiceRoleClientMock,
  dispatchNotificationMock,
  getKitchenOwnerMock,
  scheduleAfterTaskMock,
} = vi.hoisted(() => ({
  createServiceRoleClientMock: vi.fn(),
  dispatchNotificationMock: vi.fn().mockResolvedValue({ inAppWritten: true, emailQueued: true }),
  getKitchenOwnerMock: vi.fn().mockResolvedValue({ ownerProfileId: "chef-owner-1" }),
  scheduleAfterTaskMock: vi.fn((fn: () => Promise<void>) => {
    void fn();
  }),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/data/supabase/service", () => ({
  createServiceRoleClient: createServiceRoleClientMock,
}));
vi.mock("@/server/domains/notifications/after-flush", () => ({
  scheduleAfterTask: scheduleAfterTaskMock,
}));
vi.mock("@/server/domains/notifications/notification-bus.service", () => ({
  dispatchToActiveAdmins: vi.fn().mockResolvedValue(1),
  tryDispatchNotification: dispatchNotificationMock,
}));
vi.mock("@/server/data/repositories/kitchens.repo", () => ({
  getKitchenOwnerProfileId: getKitchenOwnerMock,
}));

import { POST as webhookPost } from "@/app/api/webhooks/razorpay/route";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

interface WebhookRow {
  id: string;
  provider: string;
  event_id: string;
  external_event_id: string | null;
  event_type: string;
  status: string;
  error_message: string | null;
  attempt_count: number;
  processed_at: string | null;
}

function createWebhookMockDb(opts: { amountMismatch?: boolean } = {}) {
  const webhooks: WebhookRow[] = [];
  let appliedOnce = false;

  const client = {
    from: vi.fn((table: string) => {
      if (table !== "webhook_events") throw new Error(`Unexpected table ${table}`);
      return {
        select: () => ({
          eq: () => ({
            eq: (_c: string, eventId: string) => ({
              maybeSingle: async () => ({
                data: webhooks.find((w) => w.event_id === eventId) ?? null,
                error: null,
              }),
            }),
          }),
        }),
        insert: (row: Record<string, unknown>) => ({
          select: () => ({
            single: async () => {
              const inserted: WebhookRow = {
                id: `wh-${webhooks.length + 1}`,
                provider: String(row.provider),
                event_id: String(row.event_id),
                external_event_id: String(row.external_event_id),
                event_type: String(row.event_type),
                status: "received",
                error_message: null,
                attempt_count: 1,
                processed_at: null,
              };
              webhooks.push(inserted);
              return { data: inserted, error: null };
            },
          }),
        }),
        update: (patch: Record<string, unknown>) => {
          const filters: Array<[string, unknown]> = [];
          const runMatch = () => {
            const target = webhooks.find((w) =>
              filters.every(([k, v]) => (w as unknown as Record<string, unknown>)[k] === v)
            );
            if (target) Object.assign(target, patch);
            return target ?? null;
          };
          const chain = {
            eq: (col: string, val: unknown) => (filters.push([col, val]), chain),
            select: () => ({
              single: async () => ({ data: runMatch(), error: null }),
              maybeSingle: async () => ({ data: runMatch(), error: null }),
            }),
            then: (cb: (r: { error: null }) => unknown) => (
              runMatch(),
              Promise.resolve(cb({ error: null }))
            ),
          };
          return chain;
        },
      };
    }),
    rpc: vi.fn(async (fn: string) => {
      if (fn !== "apply_razorpay_payment_verified") throw new Error(`Unexpected RPC ${fn}`);
      if (opts.amountMismatch) {
        return {
          data: null,
          error: {
            message: "amount_mismatch: expected 42000 paise, got 100 paise",
            code: "23514",
          },
        };
      }
      const already = appliedOnce;
      appliedOnce = true;
      return {
        data: {
          applied: !already,
          alreadyProcessed: already,
          paymentId: "pay-db-1",
          targetType: "order",
          targetId: "ord-1111",
          orderNumber: "ORD-20261203-0009",
          invoiceNumber: "FY26-0009",
          kitchenId: "kit-1111",
          customerId: "cust-1111",
          journalId: "jrn-1111",
        },
        error: null,
      };
    }),
  };

  return { client: client as unknown as TypedSupabaseClient, webhooks };
}

function signWebhook(body: string, secret = "whsec_live_123") {
  return createHmac("sha256", secret).update(body, "utf8").digest("hex");
}

function postSignedWebhook(body: string, eventId: string) {
  return webhookPost(
    new Request("https://app.test/api/webhooks/razorpay", {
      method: "POST",
      headers: {
        "x-razorpay-signature": signWebhook(body),
        "x-razorpay-event-id": eventId,
      },
      body,
    })
  );
}

const paymentPayload = (
  event: string,
  id: string,
  amount: number,
  created_at?: number,
  fee?: number
) =>
  JSON.stringify({
    event,
    ...(created_at ? { created_at } : {}),
    payload: {
      payment: {
        entity: { id, order_id: "order_Rzp1", amount, currency: "INR", ...(fee ? { fee } : {}) },
      },
    },
  });

describe("Razorpay Webhooks (Raw Body, Signature & Idempotency)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "whsec_live_123");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns 503 when secret is unset and 401 on invalid HMAC-SHA256 signature", async () => {
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "");
    const unconfRes = await webhookPost(
      new Request("https://app.test/api/webhooks/razorpay", { method: "POST", body: "{}" })
    );
    expect(unconfRes.status).toBe(503);

    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "whsec_live_123");
    const badSigRes = await webhookPost(
      new Request("https://app.test/api/webhooks/razorpay", {
        method: "POST",
        headers: { "x-razorpay-signature": "deadbeef" },
        body: '{"event":"payment.captured"}',
      })
    );
    expect(badSigRes.status).toBe(401);
  });

  it("handles duplicate payment.captured and order.paid idempotently without duplicate alerts", async () => {
    const db = createWebhookMockDb();
    createServiceRoleClientMock.mockReturnValue(db.client);

    const capturedPayload = paymentPayload("payment.captured", "pay_Rzp1", 42000, 17000001, 990);
    const orderPaidPayload = paymentPayload("order.paid", "pay_Rzp1", 42000, 17000002);

    const first = await postSignedWebhook(capturedPayload, "evt_cap_1");
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ ok: true, applied: true });
    expect(dispatchNotificationMock).toHaveBeenCalledTimes(2);

    const dup = await postSignedWebhook(capturedPayload, "evt_cap_1");
    expect(dup.status).toBe(200);
    expect(await dup.json()).toEqual({ ok: true, duplicate: true });

    const secondEvent = await postSignedWebhook(orderPaidPayload, "evt_paid_1");
    expect(secondEvent.status).toBe(200);
    expect(await secondEvent.json()).toEqual({ ok: true, applied: false });
    expect(dispatchNotificationMock).toHaveBeenCalledTimes(2);
  });

  it("marks webhook_events status='failed' and returns 500 when RPC flags amount_mismatch", async () => {
    const db = createWebhookMockDb({ amountMismatch: true });
    createServiceRoleClientMock.mockReturnValue(db.client);

    const tamperedPayload = paymentPayload("payment.captured", "pay_BadAmt", 100);
    const res = await postSignedWebhook(tamperedPayload, "evt_bad_amt");
    expect(res.status).toBe(500);
    expect(db.webhooks[0]?.status).toBe("failed");
    expect(db.webhooks[0]?.error_message).toContain("amount_mismatch");
  });
});
