// tests/unit/mail-hardening.test.ts
// Regression tests for nested after() guard, batch getUserById deduplication, provider_message_id fallback, and mandatoryTransactional.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { afterCallbacks } = vi.hoisted(() => ({
  afterCallbacks: [] as Array<() => Promise<void> | void>,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", async () => {
  const actual = await vi.importActual("next/server");
  return {
    ...actual,
    after: vi.fn((cb: () => Promise<void> | void) => {
      afterCallbacks.push(cb);
    }),
  };
});

import { dispatchPendingNotifications } from "@/server/adapters/notifications/dispatcher";
import { scheduleAfterTask } from "@/server/domains/notifications/after-flush";
import { dispatchNotification } from "@/server/domains/notifications/notification-bus.service";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

describe("PROMPT 34-MAIL-A outbox concurrency, nested after(), and mandatoryTransactional", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    afterCallbacks.length = 0;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("flattens nested scheduleAfterTask callbacks via AsyncLocalStorage without calling after() twice", async () => {
    const order: string[] = [];
    scheduleAfterTask(async () => {
      order.push("outer-start");
      scheduleAfterTask(async () => {
        order.push("inner");
      });
      order.push("outer-end");
    });

    expect(afterCallbacks).toHaveLength(1);
    await afterCallbacks[0]?.();
    expect(afterCallbacks).toHaveLength(1);
    expect(order).toEqual(["outer-start", "outer-end", "inner"]);
  });

  it("deduplicates getUserById per batch and persists provider_message_id with missing-column fallback", async () => {
    vi.stubEnv("BREVO_API_KEY", "");
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    const userId = "22222222-2222-4222-8222-222222222222";
    const now = new Date().toISOString();
    const rows: Tables<"notification_outbox">[] = [
      {
        id: "row-1",
        channel: "email",
        recipient: userId,
        template_key: "order_placed",
        payload: { order_number: "ORD-1" },
        idempotency_key: "k-1-123456",
        status: "processing",
        attempts: 1,
        next_attempt_at: now,
        sent_at: null,
        last_error: null,
        created_at: now,
        updated_at: now,
      },
      {
        id: "row-2",
        channel: "email",
        recipient: userId,
        template_key: "order_wallet_confirmed",
        payload: { order_number: "ORD-1" },
        idempotency_key: "k-2-123456",
        status: "processing",
        attempts: 1,
        next_attempt_at: now,
        sent_at: null,
        last_error: null,
        created_at: now,
        updated_at: now,
      },
    ];

    const getUserById = vi.fn(async () => ({
      data: { user: { id: userId, email: "diner@example.com" } },
      error: null,
    }));
    const updateCalls: Array<Record<string, unknown>> = [];
    const client = {
      rpc: vi.fn().mockResolvedValue({ data: rows, error: null }),
      from: vi.fn().mockReturnValue({
        update: (vals: Record<string, unknown>) => ({
          eq: async () => {
            updateCalls.push(vals);
            if ("provider_message_id" in vals) {
              return {
                error: { code: "42703", message: "column provider_message_id does not exist" },
              };
            }
            return { error: null };
          },
        }),
      }),
      auth: { admin: { getUserById } },
    } as unknown as TypedSupabaseClient;

    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockImplementation(
          async () => new Response(JSON.stringify({ id: "re_msg_1" }), { status: 200 })
        )
    );

    const summary = await dispatchPendingNotifications(10, { client });
    expect(summary).toEqual({ processed: 2, sent: 2, retried: 0, failed: 0 });
    expect(getUserById).toHaveBeenCalledTimes(1);
    expect(updateCalls.some((u) => u.status === "sent" && !("provider_message_id" in u))).toBe(
      true
    );
  });

  it("bypasses optional preference suppression when mandatoryTransactional is true for non-marketing receipts", async () => {
    const outboxUpserts: Array<Record<string, unknown>> = [];
    const client = {
      from: vi.fn((table: string) => {
        if (table === "notification_preferences") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    user_id: "22222222-2222-4222-8222-222222222222",
                    in_app_enabled: false,
                    email_enabled: false,
                    push_enabled: false,
                    order_updates: false,
                    subscription_updates: false,
                    marketing_opt_in: false,
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "notifications") {
          return {
            upsert: () => ({
              select: () => ({
                maybeSingle: async () => ({ data: { id: "n-1" }, error: null }),
              }),
            }),
          };
        }
        if (table === "notification_outbox") {
          return {
            upsert: async (row: Record<string, unknown>) => {
              outboxUpserts.push(row);
              return { error: null };
            },
          };
        }
        throw new Error(`Unexpected table ${table}`);
      }),
    } as unknown as TypedSupabaseClient;

    const res = await dispatchNotification(
      {
        userId: "22222222-2222-4222-8222-222222222222",
        category: "order",
        title: "Order auto-cancelled",
        body: "Refund initiated",
        dedupeKey: "sla-cancel:cust:ord-1",
        sendEmail: true,
        emailTemplateKey: "order_sla_cancelled",
        mandatoryTransactional: true,
        skipOutboxFlush: true,
      },
      { serviceClient: client }
    );

    expect(res).toEqual({ inAppWritten: true, emailQueued: true });
    expect(outboxUpserts).toHaveLength(1);
    expect(outboxUpserts[0]?.template_key).toBe("order_sla_cancelled");
  });
});
