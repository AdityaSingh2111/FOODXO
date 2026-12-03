// tests/unit/notification-outbox-and-api.test.ts
// Unit tests for legacy in_app outbox materialization, Telegram privacy guard, and /api/notifications/unread.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authorizeMock, createServerSupabaseClientMock } = vi.hoisted(() => ({
  authorizeMock: vi.fn(),
  createServerSupabaseClientMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));
vi.mock("@/server/data/supabase/server", () => ({
  createServerSupabaseClient: createServerSupabaseClientMock,
}));

import {
  GET as getUnreadNotifications,
  PATCH as patchUnreadNotifications,
} from "@/app/api/notifications/unread/route";
import { AppError } from "@/lib/errors/app-error";
import { dispatchPendingNotifications } from "@/server/adapters/notifications/dispatcher";
import { resetInMemoryRateLimitStore } from "@/server/security/rate-limit";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const USER_ID = "22222222-2222-4222-8222-222222222222";

function createOutboxAndInboxClient(opts: {
  claimedRows?: readonly Tables<"notification_outbox">[];
  notifications?: readonly Tables<"notifications">[];
}) {
  const notifUpserts: Array<{ row: Record<string, unknown>; conflict?: string | undefined }> = [];
  const outboxUpdates: Array<{ id: string; values: Record<string, unknown> }> = [];

  const from = vi.fn((table: string) => {
    if (table === "notifications") {
      const list = opts.notifications ?? [];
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
        select: (_cols: string, selOpts?: { count?: string; head?: boolean }) => {
          if (selOpts?.head) {
            return {
              eq: () => ({
                is: async () => ({
                  count: list.filter((n) => n.read_at === null).length,
                  error: null,
                }),
              }),
            };
          }
          return {
            eq: () => ({
              order: () => ({
                limit: async () => ({ data: list, error: null }),
              }),
            }),
          };
        },
      };
    }
    if (table === "notification_outbox") {
      return {
        update: (values: Record<string, unknown>) => ({
          eq: async (_col: string, id: string) => {
            outboxUpdates.push({ id, values });
            return { data: null, error: null };
          },
        }),
      };
    }
    throw new Error(`Unexpected table ${table}`);
  });

  const rpc = vi.fn(async () => ({ data: opts.claimedRows ?? [], error: null }));
  return { client: { from, rpc } as unknown as TypedSupabaseClient, notifUpserts, outboxUpdates };
}

describe("Notification outbox materialization & unread endpoint", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimitStore();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("materializes legacy in_app rows into public.notifications and blocks shared chef Telegram leaks", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "bot-token");
    vi.stubEnv("TELEGRAM_CHEF_GROUP_CHAT_ID", "-100999111");
    vi.stubEnv("TELEGRAM_ADMIN_CHAT_ID", "-100777222");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const now = new Date().toISOString();
    const { client, notifUpserts, outboxUpdates } = createOutboxAndInboxClient({
      claimedRows: [
        {
          id: "outbox-inapp",
          channel: "in_app",
          recipient: USER_ID,
          template_key: "order_placed",
          payload: { title: "Alert Title", body: "Alert Body", action_url: "/orders/1" },
          idempotency_key: "inapp-key-1",
          status: "processing",
          attempts: 1,
          next_attempt_at: now,
          sent_at: null,
          last_error: null,
          created_at: now,
          updated_at: now,
        },
        {
          id: "outbox-chef-tg",
          channel: "telegram",
          recipient: "33333333-3333-4333-8333-333333333333",
          template_key: "chef_new_order_placed",
          payload: { order_number: "ORD-9" },
          idempotency_key: "tg-chef-leak",
          status: "processing",
          attempts: 1,
          next_attempt_at: now,
          sent_at: null,
          last_error: null,
          created_at: now,
          updated_at: now,
        },
      ],
    });

    const summary = await dispatchPendingNotifications(10, { client });
    expect(summary).toEqual({ processed: 2, sent: 1, retried: 0, failed: 1 });
    expect(notifUpserts[0]?.row.user_id).toBe(USER_ID);
    expect(fetchMock).not.toHaveBeenCalled();
    const statuses = Object.fromEntries(outboxUpdates.map((u) => [u.id, u.values.status]));
    expect(statuses["outbox-inapp"]).toBe("sent");
    expect(statuses["outbox-chef-tg"]).toBe("failed");
  });

  it("enforces auth, no-store, and 60/60s rate limit on GET /api/notifications/unread", async () => {
    const mockDb = createOutboxAndInboxClient({
      notifications: [
        {
          id: "n-1",
          user_id: USER_ID,
          category: "order",
          title: "Accepted",
          body: "Cooking soon",
          action_url: "/orders/1",
          dedupe_key: "k-1",
          metadata: {},
          read_at: null,
          created_at: new Date().toISOString(),
        },
      ],
    });
    createServerSupabaseClientMock.mockResolvedValue(mockDb.client);
    authorizeMock.mockRejectedValueOnce(new AppError("UNAUTHORIZED", "Sign in required."));

    const unauth = await getUnreadNotifications();
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get("Cache-Control")).toBe("no-store");

    authorizeMock.mockResolvedValue({ userId: USER_ID, roles: ["customer"], aal: "aal1" });
    const ok = await getUnreadNotifications();
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Cache-Control")).toBe("no-store");
    expect(await ok.json()).toMatchObject({ unreadCount: 1 });

    for (let i = 0; i < 59; i++) {
      const r = await getUnreadNotifications();
      expect(r.status).toBe(200);
    }
    const limited = await getUnreadNotifications();
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBeTruthy();

    const crossOriginPatch = await patchUnreadNotifications(
      new Request("https://app.example.test/api/notifications/unread", {
        method: "PATCH",
        headers: { origin: "https://evil.example" },
        body: JSON.stringify({ action: "mark_all_read" }),
      })
    );
    expect(crossOriginPatch.status).toBe(403);
  });
});
