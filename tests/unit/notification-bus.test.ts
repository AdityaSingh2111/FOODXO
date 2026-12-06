// tests/unit/notification-bus.test.ts
// Unit tests for internal deep-link URL guards, notification preference gating, and admin fan-out.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { afterCallbacks, afterThrowsRef } = vi.hoisted(() => ({
  afterCallbacks: [] as Array<() => Promise<void> | void>,
  afterThrowsRef: { current: false },
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", async () => {
  const actual = await vi.importActual("next/server");
  return {
    ...actual,
    after: vi.fn((cb: () => Promise<void> | void) => {
      if (afterThrowsRef.current) {
        throw new Error("after() called outside request scope");
      }
      afterCallbacks.push(cb);
    }),
  };
});

import { sanitizeInternalActionUrl } from "@/lib/domain/notifications.types";
import {
  dispatchNotification,
  dispatchToActiveAdmins,
} from "@/server/domains/notifications/notification-bus.service";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const USER_ID = "22222222-2222-4222-8222-222222222222";
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function createBusMockClient(
  opts: {
    prefs?: Partial<Tables<"notification_preferences">> | null;
    adminIds?: readonly string[];
  } = {}
) {
  const notifUpserts: Array<{ row: Record<string, unknown>; conflict?: string | undefined }> = [];
  const outboxUpserts: Array<Record<string, unknown>> = [];

  const from = vi.fn((table: string) => {
    if (table === "notification_preferences") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: opts.prefs ? { user_id: USER_ID, ...opts.prefs } : null,
              error: null,
            }),
          }),
        }),
      };
    }
    if (table === "notifications") {
      return {
        upsert: (row: Record<string, unknown>, cfg?: { onConflict?: string }) => {
          notifUpserts.push({ row, conflict: cfg?.onConflict });
          return {
            select: () => ({
              maybeSingle: async () => ({
                data: {
                  id: "notif-1",
                  read_at: null,
                  created_at: new Date().toISOString(),
                  ...row,
                },
                error: null,
              }),
            }),
          };
        },
      };
    }
    if (table === "notification_outbox") {
      return {
        upsert: async (row: Record<string, unknown>) => {
          outboxUpserts.push(row);
          return { data: null, error: null };
        },
      };
    }
    if (table === "user_roles") {
      return {
        select: () => ({
          eq: () => ({
            is: async () => ({
              data: (opts.adminIds ?? []).map((profile_id) => ({ profile_id })),
              error: null,
            }),
          }),
        }),
      };
    }
    if (table === "profiles") {
      return {
        select: () => ({
          in: () => ({
            eq: async () => ({
              data: (opts.adminIds ?? []).map((id) => ({ id })),
              error: null,
            }),
          }),
        }),
      };
    }
    throw new Error(`Unexpected table ${table}`);
  });

  return {
    client: { from, rpc: vi.fn() } as unknown as TypedSupabaseClient,
    notifUpserts,
    outboxUpserts,
  };
}

describe("Notification domain & event bus", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    afterCallbacks.length = 0;
    afterThrowsRef.current = false;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("validates strictly internal relative actionUrl paths", () => {
    expect(sanitizeInternalActionUrl("/orders/ord-1")).toBe("/orders/ord-1");
    expect(sanitizeInternalActionUrl("/")).toBe("/");
    expect(sanitizeInternalActionUrl("https://evil.test/phish")).toBeNull();
    expect(sanitizeInternalActionUrl("//evil.test/phish")).toBeNull();
    expect(sanitizeInternalActionUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeInternalActionUrl("/orders/1\r\nSet-Cookie:a=b")).toBeNull();
  });

  it("writes deduplicated in-app alerts, queues emails, and degrades outside request scope", async () => {
    const { client, notifUpserts, outboxUpserts } = createBusMockClient();
    afterThrowsRef.current = true;

    const result = await dispatchNotification(
      {
        userId: USER_ID,
        category: "order",
        title: "Order placed",
        body: "Order ORD-1 is waiting for UPI.",
        actionUrl: "https://external.example/bad",
        dedupeKey: "order:1:placed",
        sendEmail: true,
        emailTemplateKey: "order_placed",
      },
      { serviceClient: client }
    );

    expect(result).toEqual({ inAppWritten: true, emailQueued: true });
    expect(notifUpserts[0]?.conflict).toBe("user_id,dedupe_key");
    expect(notifUpserts[0]?.row.action_url).toBeNull();
    expect(outboxUpserts[0]?.channel).toBe("email");
    expect(outboxUpserts[0]?.idempotency_key).toBe("email:order:1:placed");
  });

  it("uses explicit emailIdempotencyKey for outbox deduplication when provided", async () => {
    const { client, notifUpserts, outboxUpserts } = createBusMockClient();
    afterThrowsRef.current = true;

    const result = await dispatchNotification(
      {
        userId: USER_ID,
        category: "payment",
        title: "Payment verified — ORD-1",
        body: "Confirmed.",
        actionUrl: "/orders/ord-1",
        dedupeKey: "payment-verify:cust:pay-1:verified",
        emailIdempotencyKey: "notify-verify-cust:pay-1",
        sendEmail: true,
        emailTemplateKey: "customer_order_payment_verified",
      },
      { serviceClient: client }
    );

    expect(result).toEqual({ inAppWritten: true, emailQueued: true });
    expect(notifUpserts[0]?.row.dedupe_key).toBe("payment-verify:cust:pay-1:verified");
    expect(outboxUpserts[0]?.idempotency_key).toBe("notify-verify-cust:pay-1");
  });

  it("respects marketing_opt_in and category/channel preferences cleanly", async () => {
    const blockedMock = createBusMockClient({ prefs: { marketing_opt_in: false } });
    const blocked = await dispatchNotification(
      {
        userId: USER_ID,
        category: "marketing",
        title: "Weekend Thali",
        body: "Special meal",
        dedupeKey: "mkt-1",
      },
      { serviceClient: blockedMock.client }
    );
    expect(blocked).toEqual({
      inAppWritten: false,
      emailQueued: false,
      skippedReason: "marketing_opt_out",
    });

    const allowedMock = createBusMockClient({
      prefs: {
        marketing_opt_in: true,
        in_app_enabled: true,
        email_enabled: false,
        order_updates: false,
        subscription_updates: true,
        push_enabled: false,
      },
    });
    const orderSkipped = await dispatchNotification(
      {
        userId: USER_ID,
        category: "order",
        title: "Updated",
        body: "Status changed",
        dedupeKey: "ord-upd",
      },
      { serviceClient: allowedMock.client }
    );
    expect(orderSkipped.skippedReason).toBe("order_updates_disabled");

    const mktSent = await dispatchNotification(
      {
        userId: USER_ID,
        category: "marketing",
        title: "Allowed Promo",
        body: "Enabled!",
        dedupeKey: "mkt-2",
        sendEmail: true,
        emailTemplateKey: "marketing",
      },
      { serviceClient: allowedMock.client }
    );
    expect(mktSent).toEqual({ inAppWritten: true, emailQueued: false });
  });

  it("fans out admin alerts to active non-revoked admins only", async () => {
    const { client, notifUpserts } = createBusMockClient({ adminIds: [ADMIN_ID] });
    const count = await dispatchToActiveAdmins(
      {
        category: "payment",
        title: "UTR verification",
        body: "Verify ORD-2",
        actionUrl: "/admin/payments",
        dedupeKey: "utr:2",
      },
      { serviceClient: client }
    );
    expect(count).toBe(1);
    expect(notifUpserts[0]?.row.user_id).toBe(ADMIN_ID);
    expect(notifUpserts[0]?.row.action_url).toBe("/admin/payments");
  });
});
