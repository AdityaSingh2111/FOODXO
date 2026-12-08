// tests/unit/notification-bus.test.ts
// Unit tests for internal deep-link URL guards, notification preference gating, and admin fan-out.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { afterCallbacks, afterThrowsRef, deliverPushMock } = vi.hoisted(() => ({
  afterCallbacks: [] as Array<() => Promise<void> | void>,
  afterThrowsRef: { current: false },
  deliverPushMock: vi.fn().mockResolvedValue({ sentCount: 1, deactivatedCount: 0 }),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/domains/notifications/push-dispatch.service", () => ({
  deliverWebPushForNotification: deliverPushMock,
}));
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
  const pushDedupeClaims: Array<Record<string, unknown>> = [];
  const outboxUpserts: Array<Record<string, unknown>> = [];
  const seenNotifKeys = new Set<string>();
  const seenPushKeys = new Set<string>();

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
        upsert: (
          row: Record<string, unknown>,
          cfg?: { onConflict?: string; ignoreDuplicates?: boolean }
        ) => {
          notifUpserts.push({ row, conflict: cfg?.onConflict });
          const dedupe = typeof row.dedupe_key === "string" ? row.dedupe_key : null;
          const composite = dedupe ? `${String(row.user_id)}|${dedupe}` : null;
          const isDup =
            composite !== null && cfg?.ignoreDuplicates === true && seenNotifKeys.has(composite);
          if (composite !== null) seenNotifKeys.add(composite);
          return {
            select: () => ({
              maybeSingle: async () => ({
                data: isDup
                  ? null
                  : {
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
    if (table === "push_dispatch_dedupes") {
      return {
        upsert: (
          row: Record<string, unknown>,
          cfg?: { onConflict?: string; ignoreDuplicates?: boolean }
        ) => {
          pushDedupeClaims.push(row);
          const composite = `${String(row.user_id)}|${String(row.dedupe_key)}`;
          const isDup = cfg?.ignoreDuplicates === true && seenPushKeys.has(composite);
          seenPushKeys.add(composite);
          return {
            select: () => ({
              maybeSingle: async () => ({
                data: isDup ? null : { dedupe_key: row.dedupe_key },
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
    pushDedupeClaims,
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

  it("deduplicates Web Push when in_app_enabled is true and skips push_dispatch_dedupes on duplicate", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "test-public-key");
    vi.stubEnv("VAPID_PRIVATE_KEY", "test-private-key");

    const { client, pushDedupeClaims } = createBusMockClient({
      prefs: {
        in_app_enabled: true,
        email_enabled: false,
        push_enabled: true,
        order_updates: true,
        subscription_updates: true,
        marketing_opt_in: false,
      },
    });

    const first = await dispatchNotification(
      {
        userId: USER_ID,
        category: "admin",
        title: "Daily IST Ops Digest — 2026-12-08",
        body: "Summary",
        dedupeKey: "ops-digest:admin:2026-12-08",
      },
      { serviceClient: client }
    );
    expect(first).toEqual({ inAppWritten: true, emailQueued: false, pushScheduled: true });
    expect(pushDedupeClaims).toHaveLength(1);

    const second = await dispatchNotification(
      {
        userId: USER_ID,
        category: "admin",
        title: "Daily IST Ops Digest — 2026-12-08",
        body: "Summary",
        dedupeKey: "ops-digest:admin:2026-12-08",
      },
      { serviceClient: client }
    );
    expect(second).toEqual({ inAppWritten: false, emailQueued: false });
    expect(pushDedupeClaims).toHaveLength(1);

    for (const cb of afterCallbacks) {
      await cb();
    }
    expect(deliverPushMock).toHaveBeenCalledTimes(1);
  });

  it("deduplicates Web Push atomically via push_dispatch_dedupes when in_app_enabled is false", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "test-public-key");
    vi.stubEnv("VAPID_PRIVATE_KEY", "test-private-key");

    const { client, notifUpserts, pushDedupeClaims } = createBusMockClient({
      prefs: {
        in_app_enabled: false,
        email_enabled: false,
        push_enabled: true,
        order_updates: true,
        subscription_updates: true,
        marketing_opt_in: true,
      },
    });

    const first = await dispatchNotification(
      {
        userId: USER_ID,
        category: "marketing",
        title: "Lunch cutoff soon",
        body: "Reserve now",
        dedupeKey: "nudge:lunch_cutoff:2026-12-08:u1",
      },
      { serviceClient: client }
    );
    expect(first).toEqual({ inAppWritten: false, emailQueued: false, pushScheduled: true });
    expect(notifUpserts).toHaveLength(0);
    expect(pushDedupeClaims).toHaveLength(1);

    const second = await dispatchNotification(
      {
        userId: USER_ID,
        category: "marketing",
        title: "Lunch cutoff soon",
        body: "Reserve now",
        dedupeKey: "nudge:lunch_cutoff:2026-12-08:u1",
      },
      { serviceClient: client }
    );
    expect(second).toEqual({ inAppWritten: false, emailQueued: false });
    expect(pushDedupeClaims).toHaveLength(2);

    for (const cb of afterCallbacks) {
      await cb();
    }
    expect(deliverPushMock).toHaveBeenCalledTimes(1);
  });
});
