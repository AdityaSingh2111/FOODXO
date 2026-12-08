// tests/unit/admin-ops-alerts.test.ts
// Unit tests for severity-based admin alert routing, dead-letter alerts, and SLA/digest cron sweeps.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { afterCallbacks, deliverPushMock } = vi.hoisted(() => ({
  afterCallbacks: [] as Array<() => Promise<void> | void>,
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
      afterCallbacks.push(cb);
    }),
  };
});

import { notifyDeadLetterOutboxFailure } from "@/server/adapters/notifications/dead-letter-alert";
import { buildEmailContent, buildTelegramMessage } from "@/server/adapters/notifications/templates";
import { dispatchToActiveAdmins } from "@/server/domains/notifications/notification-bus.service";
import {
  isDailyOpsDigestWindowIst,
  runOpsAlertsAndDigestCron,
} from "@/server/domains/operations/ops-alerts-cron.service";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function createAdminAlertMockDb(
  opts: {
    adminIds?: readonly string[];
    pushEnabled?: boolean;
    overdueTickets?: readonly Record<string, unknown>[];
    stalePayments?: readonly Record<string, unknown>[];
    staleSubs?: readonly Record<string, unknown>[];
  } = {}
) {
  const notifUpserts: Array<Record<string, unknown>> = [];
  const outboxUpserts: Array<Record<string, unknown>> = [];
  const seenNotifKeys = new Set<string>();
  const seenOutboxKeys = new Set<string>();
  const seenPushKeys = new Set<string>();

  const from = vi.fn((table: string) => {
    if (table === "user_roles") {
      return {
        select: () => ({
          eq: () => ({
            is: async () => ({
              data: (opts.adminIds ?? [ADMIN_ID]).map((profile_id) => ({ profile_id })),
              error: null,
            }),
          }),
        }),
      };
    }
    if (table === "profiles") {
      return {
        select: (_cols: string, selectOpts?: { count?: string; head?: boolean }) => {
          if (selectOpts?.head) {
            return {
              gte: async () => ({ count: 4, error: null }),
            };
          }
          return {
            in: () => ({
              eq: async () => ({
                data: (opts.adminIds ?? [ADMIN_ID]).map((id) => ({ id })),
                error: null,
              }),
            }),
          };
        },
      };
    }
    if (table === "notification_preferences") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                user_id: ADMIN_ID,
                in_app_enabled: true,
                email_enabled: true,
                push_enabled: opts.pushEnabled ?? false,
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
        upsert: (row: Record<string, unknown>, cfg?: { ignoreDuplicates?: boolean }) => {
          const composite = `${String(row.user_id)}|${String(row.dedupe_key)}`;
          const isDup = cfg?.ignoreDuplicates === true && seenNotifKeys.has(composite);
          seenNotifKeys.add(composite);
          if (!isDup) notifUpserts.push(row);
          return {
            select: () => ({
              maybeSingle: async () => ({
                data: isDup
                  ? null
                  : {
                      id: `n-${notifUpserts.length}`,
                      read_at: null,
                      created_at: "2026-12-06T00:00:00Z",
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
        upsert: (row: Record<string, unknown>, cfg?: { ignoreDuplicates?: boolean }) => {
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
        upsert: async (row: Record<string, unknown>, cfg?: { ignoreDuplicates?: boolean }) => {
          const idem = String(row.idempotency_key);
          const isDup = cfg?.ignoreDuplicates === true && seenOutboxKeys.has(idem);
          seenOutboxKeys.add(idem);
          if (!isDup) outboxUpserts.push(row);
          return { data: null, error: null };
        },
        select: () => ({
          eq: async () => ({ count: 1, error: null }),
        }),
      };
    }
    if (table === "runtime_configs") {
      return {
        select: async () => ({ data: [], error: null }),
      };
    }
    if (table === "support_tickets") {
      return {
        select: () => ({
          in: () => ({
            lte: () => ({
              order: () => ({
                limit: async () => ({ data: opts.overdueTickets ?? [], error: null }),
              }),
            }),
          }),
        }),
      };
    }
    if (table === "payments") {
      return {
        select: () => ({
          eq: () => ({
            lte: () => ({
              order: () => ({
                limit: async () => ({ data: opts.stalePayments ?? [], error: null }),
              }),
            }),
          }),
          in: async () => ({ count: opts.stalePayments?.length ?? 0, error: null }),
        }),
      };
    }
    if (table === "tiffin_subscriptions") {
      return {
        select: () => ({
          eq: (col: string) => {
            if (col === "status") {
              return {
                lte: () => ({
                  order: () => ({
                    limit: async () => ({ data: opts.staleSubs ?? [], error: null }),
                  }),
                }),
                then: (resolve: (v: { count: number; error: null }) => void) =>
                  resolve({ count: 3, error: null }),
              };
            }
            return { count: 3, error: null };
          },
        }),
      };
    }
    interface DefaultQueryChain {
      eq: () => DefaultQueryChain;
      in: () => Promise<{ data: unknown[]; count: number; error: null }>;
      then: (resolve: (v: { count: number; error: null }) => void) => void;
    }
    const makeDefaultChain = (): DefaultQueryChain => ({
      eq: () => makeDefaultChain(),
      in: async () => ({ data: [], count: 0, error: null }),
      then: (resolve) => resolve({ count: 0, error: null }),
    });
    return {
      select: () => makeDefaultChain(),
    };
  });

  return {
    client: { from, rpc: vi.fn() } as unknown as TypedSupabaseClient,
    notifUpserts,
    outboxUpserts,
  };
}

describe("Admin ops alert routing, templates, DLQ, and SLA/digest cron", () => {
  beforeEach(() => {
    afterCallbacks.length = 0;
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("routes severity=info in-app only, action_required with email, and critical with email + Telegram", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ ok: true, result: { message_id: 99 } }), { status: 200 })
      );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "bot-token-test");
    vi.stubEnv("TELEGRAM_ADMIN_CHAT_ID", "-100123456");

    const mock = createAdminAlertMockDb();

    await dispatchToActiveAdmins(
      {
        category: "admin",
        severity: "info",
        title: "Demand milestone reached",
        body: "10 requests in Indiranagar.",
        actionUrl: "/admin/demand",
        dedupeKey: "demand:10",
      },
      { serviceClient: mock.client }
    );
    expect(mock.notifUpserts).toHaveLength(1);
    expect(mock.outboxUpserts).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();

    await dispatchToActiveAdmins(
      {
        category: "partner",
        severity: "action_required",
        title: "New chef KYC",
        body: "Review Meera Kitchen.",
        actionUrl: "/admin/partners",
        dedupeKey: "kyc:1",
      },
      { serviceClient: mock.client }
    );
    expect(mock.notifUpserts).toHaveLength(2);
    expect(mock.outboxUpserts).toHaveLength(1);
    expect(mock.outboxUpserts[0]).toMatchObject({
      channel: "email",
      template_key: "admin_ops_alert",
    });
    expect(fetchMock).not.toHaveBeenCalled();

    await dispatchToActiveAdmins(
      {
        category: "admin",
        severity: "critical",
        title: "Webhook failed",
        body: "Razorpay webhook processing failed.",
        actionUrl: "/admin",
        dedupeKey: "wh:1",
      },
      { serviceClient: mock.client }
    );
    expect(mock.notifUpserts).toHaveLength(3);
    expect(mock.outboxUpserts).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("formats admin_ops_alert email and Telegram messages cleanly", () => {
    const email = buildEmailContent("admin_ops_alert", {
      severity: "critical",
      title: "Razorpay refund failed",
      body: "Manual follow-up needed.",
      action_url: "/admin/refunds",
    });
    expect(email.subject).toContain("[CRITICAL] Razorpay refund failed");
    expect(email.text).toContain("/admin/refunds");

    const tg = buildTelegramMessage("admin_ops_alert", {
      severity: "critical",
      title: "Razorpay refund failed",
      body: "Manual follow-up needed.",
      action_url: "/admin/refunds",
    });
    expect(tg).toContain("[CRITICAL] Razorpay refund failed");
    expect(tg).toContain("Path: /admin/refunds");
  });

  it("emits dead-letter admin alert for customer outbox failures and skips admin_ops loops", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ ok: true, result: { message_id: 77 } }), { status: 200 })
      );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "bot-token-test");
    vi.stubEnv("TELEGRAM_ADMIN_CHAT_ID", "-100123456");

    const mock = createAdminAlertMockDb();
    const baseRow: Tables<"notification_outbox"> = {
      id: "outbox-1",
      channel: "email",
      recipient: "22222222-2222-4222-8222-222222222222",
      template_key: "order_placed",
      payload: {},
      idempotency_key: "email:order:1",
      status: "failed",
      attempts: 5,
      next_attempt_at: new Date().toISOString(),
      sent_at: null,
      last_error: "550 bounce",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    await notifyDeadLetterOutboxFailure(mock.client, baseRow, "550 bounce");
    expect(mock.notifUpserts).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await notifyDeadLetterOutboxFailure(
      mock.client,
      { ...baseRow, id: "outbox-2", template_key: "admin_ops_alert" },
      "bounce"
    );
    expect(mock.notifUpserts).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("escalates overdue support tickets, stale UTRs, and triggers daily digest in 21:00-21:30 IST", async () => {
    // 21:15 IST = 15:45 UTC
    const istEvening = new Date("2026-12-06T15:45:00.000Z");
    expect(isDailyOpsDigestWindowIst(istEvening)).toBe(true);
    expect(isDailyOpsDigestWindowIst(new Date("2026-12-06T10:00:00.000Z"))).toBe(false);

    const mock = createAdminAlertMockDb({
      overdueTickets: [
        {
          id: "tic-1",
          ticket_number: "SUP-20261206-1111",
          priority: "urgent",
          subject: "Payment deduction issue",
          sla_due_at: "2026-12-06T14:00:00.000Z",
        },
      ],
      stalePayments: [
        {
          id: "pay-1",
          order_id: "ord-1",
          submitted_utr: "123456789012",
          utr_submitted_at: "2026-12-06T15:00:00.000Z",
        },
      ],
      staleSubs: [
        {
          id: "sub-1",
          subscription_number: "SUB-001",
          upi_utr: "987654321098",
          payment_submitted_at: "2026-12-06T15:00:00.000Z",
        },
      ],
    });

    const summary = await runOpsAlertsAndDigestCron({
      now: istEvening,
      serviceClient: mock.client,
    });

    expect(summary.overdueSupportAlerted).toBe(1);
    expect(summary.staleOrderUtrsAlerted).toBe(1);
    expect(summary.staleSubUtrsAlerted).toBe(1);
    expect(summary.dailyDigestSent).toBe(true);
    expect(mock.notifUpserts.some((n) => String(n.title).includes("Daily IST Ops Digest"))).toBe(
      true
    );
  });

  it("sends only 1 Daily IST Ops Digest push, email, and in-app alert across repeated cron ticks in 21:00-21:30 IST", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "test-public-key");
    vi.stubEnv("VAPID_PRIVATE_KEY", "test-private-key");

    const mock = createAdminAlertMockDb({ pushEnabled: true });
    // 21:00 IST and 21:02 IST (15:30 UTC and 15:32 UTC)
    const run1 = await runOpsAlertsAndDigestCron({
      now: new Date("2026-12-08T15:30:00.000Z"),
      serviceClient: mock.client,
    });
    const run2 = await runOpsAlertsAndDigestCron({
      now: new Date("2026-12-08T15:32:00.000Z"),
      serviceClient: mock.client,
    });

    expect(run1.dailyDigestSent).toBe(true);
    expect(run2.dailyDigestSent).toBe(false);
    expect(mock.notifUpserts).toHaveLength(1);
    expect(mock.outboxUpserts).toHaveLength(1);

    for (const cb of afterCallbacks) {
      await cb();
    }
    expect(deliverPushMock).toHaveBeenCalledTimes(1);
  });
});
