// tests/unit/razorpay-webhook-ignored.test.ts
// Regression test ensuring non-captured Razorpay webhook payloads never trigger settlement RPC.

import { createHmac } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpcMock = vi.fn();

vi.mock("server-only", () => ({}));

import { handleRazorpayWebhook } from "@/server/domains/payments/razorpay-webhook.service";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

describe("Razorpay Webhook Non-Captured Payment Guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "whsec_guard");
  });

  afterEach(() => vi.unstubAllEnvs());

  it("ignores order.paid when payment entity status is created or failed without activating order", async () => {
    const db = {
      from: vi.fn(() => ({
        select: () => ({
          eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
        }),
        insert: () => ({
          select: () => ({ single: async () => ({ data: { id: "wh-1" }, error: null }) }),
        }),
        update: () => ({ eq: async () => ({ error: null }) }),
      })),
      rpc: rpcMock,
    } as unknown as TypedSupabaseClient;

    const rawBody = JSON.stringify({
      event: "order.paid",
      payload: {
        payment: {
          entity: {
            id: "pay_1",
            order_id: "order_Test1",
            status: "created",
            amount: 50_000,
            currency: "INR",
          },
        },
      },
    });
    const sig = createHmac("sha256", "whsec_guard").update(rawBody, "utf8").digest("hex");
    const res = await handleRazorpayWebhook(
      { rawBody, signatureHeader: sig, eventIdHeader: "evt_noncap" },
      db
    );
    expect(res).toEqual({ statusCode: 200, body: { ok: true, ignored: true } });
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("treats active in-flight webhook within 60s lease as duplicate without re-running settlement", async () => {
    const db = {
      from: vi.fn(() => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: "wh-live",
                  provider: "razorpay",
                  event_id: "evt_inflight",
                  status: "received",
                  attempt_count: 1,
                  updated_at: new Date().toISOString(),
                },
                error: null,
              }),
            }),
          }),
        }),
      })),
      rpc: rpcMock,
    } as unknown as TypedSupabaseClient;

    const rawBody = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_1",
            order_id: "order_1",
            status: "captured",
            amount: 50_000,
            currency: "INR",
          },
        },
      },
    });
    const sig = createHmac("sha256", "whsec_guard").update(rawBody, "utf8").digest("hex");
    const res = await handleRazorpayWebhook(
      { rawBody, signatureHeader: sig, eventIdHeader: "evt_inflight" },
      db
    );
    expect(res).toEqual({ statusCode: 200, body: { ok: true, duplicate: true } });
    expect(rpcMock).not.toHaveBeenCalled();
  });
});
