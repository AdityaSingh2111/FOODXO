// tests/unit/outbox-migration-00023.test.ts
// Regression tests for 00023 SQL outbox reliability invariants, provider_message_id persistence, and AAL2 replay action.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  authorizeMock,
  enforceRateLimitMock,
  revalidatePathMock,
  createServerClientMock,
  createServiceClientMock,
  scheduleOutboxFlushMock,
} = vi.hoisted(() => ({
  authorizeMock: vi.fn(),
  enforceRateLimitMock: vi.fn(),
  revalidatePathMock: vi.fn(),
  createServerClientMock: vi.fn(),
  createServiceClientMock: vi.fn(),
  scheduleOutboxFlushMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));
vi.mock("@/server/security/rate-limit", () => ({
  enforceActionRateLimit: enforceRateLimitMock,
}));
vi.mock("@/server/data/supabase/server", () => ({
  createServerSupabaseClient: createServerClientMock,
}));
vi.mock("@/server/data/supabase/service", () => ({
  createServiceRoleClient: createServiceClientMock,
}));
vi.mock("@/server/domains/notifications/after-flush", () => ({
  scheduleOutboxFlush: scheduleOutboxFlushMock,
}));

import { AppError } from "@/lib/errors/app-error";
import { retryFailedOutboxItemAction } from "@/server/actions/admin-ops.actions";
import { markOutboxNotificationSent } from "@/server/data/repositories/operations.repo";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const MIGRATION_00023_PATH = resolve(
  process.cwd(),
  "supabase/migrations/00023_email_outbox_reliability_and_dedupe.sql"
);
const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const OUTBOX_ID = "22222222-2222-4222-8222-222222222222";

describe("00023 SQL outbox reliability and dedupe invariants", () => {
  it("enforces provider_message_id, 5m stale-lock recovery, legacy telegram removal, and safe search_path", () => {
    const sql = readFileSync(MIGRATION_00023_PATH, "utf8");

    expect(sql).toContain("ADD COLUMN IF NOT EXISTS provider_message_id TEXT");
    expect(sql).toContain("idx_notification_outbox_stale_processing");
    expect(sql).toContain("n.status = 'processing'");
    expect(sql).toContain("n.updated_at < now() - interval '5 minutes'");

    expect(sql).not.toContain("v_order.kitchen_id::TEXT");
    expect(sql).not.toContain("'notify-order:%s:%s:%s'");
    expect(sql).not.toContain("'notify-refund-app:%s'");
    expect(sql).not.toContain("'notify-refund-proc:%s'");
    expect(sql).not.toContain("'notify-refund-rej:%s'");
    expect(sql).toContain(
      "jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number, 'note', v_note)"
    );

    expect(sql).toContain(
      "REVOKE ALL ON FUNCTION public.rpc_claim_outbox_notifications(INTEGER) FROM PUBLIC, anon, authenticated;"
    );
    expect(sql).toContain(
      "GRANT EXECUTE ON FUNCTION public.rpc_claim_outbox_notifications(INTEGER) TO service_role;"
    );

    const definerCount = (sql.match(/SECURITY DEFINER/g) ?? []).length;
    const safeSearchPathCount = (sql.match(/SET search_path = public, pg_temp/g) ?? []).length;
    expect(definerCount).toBe(5);
    expect(safeSearchPathCount).toBe(definerCount);
  });
});

describe("markOutboxNotificationSent provider_message_id persistence", () => {
  it("stores provider_message_id alongside status='sent' in one update when column exists", async () => {
    const updates: Array<Record<string, unknown>> = [];
    const client = {
      from: vi.fn().mockReturnValue({
        update: (vals: Record<string, unknown>) => ({
          eq: async () => {
            updates.push(vals);
            return { error: null };
          },
        }),
      }),
    } as unknown as TypedSupabaseClient;

    await markOutboxNotificationSent(client, OUTBOX_ID, "<brevo-msg-42>");

    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({
      status: "sent",
      last_error: null,
      provider_message_id: "<brevo-msg-42>",
    });
  });
});

describe("retryFailedOutboxItemAction (AAL2 admin replay)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    enforceRateLimitMock.mockResolvedValue(undefined);
    createServerClientMock.mockResolvedValue({ mock: "db" });
  });

  it("blocks non-AAL2 callers cleanly without touching notification_outbox", async () => {
    authorizeMock.mockRejectedValueOnce(new AppError("FORBIDDEN", "Admin AAL2 MFA required."));

    const res = await retryFailedOutboxItemAction({ notificationId: OUTBOX_ID });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("FORBIDDEN");
    }
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("resets a failed row to pending, writes audit_logs, schedules flush, and revalidates /admin", async () => {
    authorizeMock.mockResolvedValueOnce({ userId: ADMIN_ID, roles: ["admin"], aal: "aal2" });

    const outboxUpdatePayloads: Array<Record<string, unknown>> = [];
    const auditPayloads: Array<Record<string, unknown>> = [];
    const statusFilterSpy = vi.fn();

    const svcClient = {
      from: vi.fn((table: string) => {
        if (table === "notification_outbox") {
          return {
            update: (vals: Record<string, unknown>) => {
              outboxUpdatePayloads.push(vals);
              return {
                eq: () => ({
                  in: (col: string, statuses: string[]) => {
                    statusFilterSpy(col, statuses);
                    return {
                      select: () => ({
                        maybeSingle: async () => ({
                          data: {
                            id: OUTBOX_ID,
                            channel: "email",
                            template_key: "order_placed",
                            status: "pending",
                            attempts: 0,
                          },
                          error: null,
                        }),
                      }),
                    };
                  },
                }),
              };
            },
          };
        }
        if (table === "audit_logs") {
          return {
            insert: (row: Record<string, unknown>) => {
              auditPayloads.push(row);
              return {
                select: () => ({
                  single: async () => ({ data: { id: "aud-1", ...row }, error: null }),
                }),
              };
            },
          };
        }
        throw new Error(`Unexpected table ${table}`);
      }),
    } as unknown as TypedSupabaseClient;

    createServiceClientMock.mockReturnValue(svcClient);

    const res = await retryFailedOutboxItemAction({ notificationId: OUTBOX_ID });

    expect(res).toEqual({
      ok: true,
      data: { notificationId: OUTBOX_ID, status: "pending", templateKey: "order_placed" },
    });
    expect(authorizeMock).toHaveBeenCalledWith(
      expect.objectContaining({ requiredRole: "admin", requireAdminAal2: true })
    );
    expect(statusFilterSpy).toHaveBeenCalledWith("status", ["failed", "dead_letter"]);
    expect(outboxUpdatePayloads[0]).toMatchObject({
      status: "pending",
      attempts: 0,
      last_error: null,
    });
    expect(auditPayloads[0]).toMatchObject({
      actor_id: ADMIN_ID,
      actor_role: "admin",
      action: "admin.outbox.retried",
      entity_type: "notification_outbox",
      entity_id: OUTBOX_ID,
    });
    expect(scheduleOutboxFlushMock).toHaveBeenCalledWith(svcClient);
    expect(revalidatePathMock).toHaveBeenCalledWith("/admin");
  });

  it("returns NOT_FOUND when the outbox row is missing or already sent/pending", async () => {
    authorizeMock.mockResolvedValueOnce({ userId: ADMIN_ID, roles: ["admin"], aal: "aal2" });
    createServiceClientMock.mockReturnValue({
      from: vi.fn().mockReturnValue({
        update: () => ({
          eq: () => ({
            in: () => ({
              select: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
            }),
          }),
        }),
      }),
    });

    const res = await retryFailedOutboxItemAction({ notificationId: OUTBOX_ID });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("NOT_FOUND");
    }
  });
});
