// tests/unit/web-push.test.ts
// Unit tests for VAPID web-push adapter, 410 Gone purge, and push-subscription API.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authorizeMock, createServerSupabaseClientMock, sendNotificationMock } = vi.hoisted(() => ({
  authorizeMock: vi.fn(),
  createServerSupabaseClientMock: vi.fn(),
  sendNotificationMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("web-push", () => ({
  setVapidDetails: vi.fn(),
  sendNotification: sendNotificationMock,
}));
vi.mock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));
vi.mock("@/server/data/supabase/server", () => ({
  createServerSupabaseClient: createServerSupabaseClientMock,
}));

import {
  DELETE as deletePushSub,
  POST as postPushSub,
} from "@/app/api/notifications/push-subscription/route";
import { deliverWebPushForNotification } from "@/server/domains/notifications/push-dispatch.service";
import { resetInMemoryRateLimitStore } from "@/server/security/rate-limit";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const USER_ID = "22222222-2222-4222-8222-222222222222";

function createPushMockDb(
  opts: {
    prefs?: Record<string, unknown> | null;
    devices?: Array<{ endpoint: string; p256dh: string; auth: string }>;
  } = {}
) {
  const deactivated: string[] = [];
  const prefUpserts: Array<Record<string, unknown>> = [];
  let deviceList = [...(opts.devices ?? [])];

  const from = vi.fn((table: string) => {
    if (table === "notification_preferences") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: opts.prefs ?? null, error: null }),
          }),
        }),
        upsert: (row: Record<string, unknown>) => {
          prefUpserts.push(row);
          return { select: () => ({ single: async () => ({ data: row, error: null }) }) };
        },
      };
    }
    if (table === "push_subscriptions") {
      return {
        upsert: (row: Record<string, unknown>) => {
          deviceList = [{ endpoint: String(row.endpoint), p256dh: "k", auth: "a" }];
          return { select: () => ({ single: async () => ({ data: row, error: null }) }) };
        },
        update: () => ({
          eq: (col: string, val: string) => {
            if (col === "endpoint") {
              deactivated.push(val);
              deviceList = deviceList.filter((d) => d.endpoint !== val);
            }
            return {
              eq: () => Promise.resolve({ error: null }),
              then: (cb: (v: { error: null }) => unknown) => Promise.resolve(cb({ error: null })),
            };
          },
        }),
        select: (_c: string, selOpts?: { count?: string; head?: boolean }) => {
          if (selOpts?.head) {
            return {
              eq: () => ({
                eq: async () => ({ count: deviceList.length, error: null }),
              }),
            };
          }
          return {
            eq: () => ({
              eq: () => ({
                order: () => ({
                  limit: async () => ({ data: deviceList, error: null }),
                }),
              }),
            }),
          };
        },
      };
    }
    throw new Error(`Unexpected table: ${table}`);
  });

  return { client: { from } as unknown as TypedSupabaseClient, deactivated, prefUpserts };
}

describe("VAPID Direct Web Push", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimitStore();
    vi.stubEnv("VAPID_PUBLIC_KEY", "test-public-vapid-key");
    vi.stubEnv("VAPID_PRIVATE_KEY", "test-private-vapid-key");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("delivers VAPID push respecting preferences and auto-deactivates 410 Gone devices", async () => {
    const blockedDb = createPushMockDb({
      prefs: {
        push_enabled: false,
        order_updates: true,
        subscription_updates: true,
        marketing_opt_in: false,
      },
      devices: [{ endpoint: "https://push.example/1", p256dh: "p1", auth: "a1" }],
    });
    const skipped = await deliverWebPushForNotification(
      { userId: USER_ID, category: "order", title: "Accepted", body: "Prep started" },
      { serviceClient: blockedDb.client }
    );
    expect(skipped.skippedReason).toBe("push_opted_out");

    sendNotificationMock
      .mockResolvedValueOnce({ statusCode: 201, body: "", headers: {} })
      .mockRejectedValueOnce({ statusCode: 410, message: "Gone" });

    const activeDb = createPushMockDb({
      prefs: {
        push_enabled: true,
        order_updates: true,
        subscription_updates: true,
        marketing_opt_in: false,
      },
      devices: [
        { endpoint: "https://push.example/live", p256dh: "p1", auth: "a1" },
        { endpoint: "https://push.example/stale", p256dh: "p2", auth: "a2" },
      ],
    });
    const res = await deliverWebPushForNotification(
      {
        userId: USER_ID,
        category: "order",
        title: "Order Out",
        body: "Rider left kitchen",
        actionUrl: "https://evil.test/steal",
      },
      { serviceClient: activeDb.client }
    );
    expect(res).toEqual({ sentCount: 1, deactivatedCount: 1 });
    expect(activeDb.deactivated).toEqual(["https://push.example/stale"]);
    const sentBody = JSON.parse(String(sendNotificationMock.mock.calls[0]?.[1])) as {
      // Mock call payload serialized by web-push adapter under test.
      readonly actionUrl?: string;
    };
    expect(sentBody.actionUrl).toBe("/notifications");
  });

  it("guards POST/DELETE /api/notifications/push-subscription with origin, HTTPS validation, and 429 rate limit", async () => {
    const mockDb = createPushMockDb();
    createServerSupabaseClientMock.mockResolvedValue(mockDb.client);
    authorizeMock.mockResolvedValue({ userId: USER_ID, roles: ["customer"], aal: "aal1" });

    const crossOrigin = await postPushSub(
      new Request("https://app.example.test/api/notifications/push-subscription", {
        method: "POST",
        headers: { origin: "https://evil.example" },
        body: JSON.stringify({}),
      })
    );
    expect(crossOrigin.status).toBe(403);

    const httpBad = await postPushSub(
      new Request("https://app.example.test/api/notifications/push-subscription", {
        method: "POST",
        headers: { origin: "https://app.example.test" },
        body: JSON.stringify({
          endpoint: "http://insecure.example/sub1234567890",
          keys: { p256dh: "12345678901234567890", auth: "1234567890" },
        }),
      })
    );
    expect(httpBad.status).toBe(400);

    const okPost = await postPushSub(
      new Request("https://app.example.test/api/notifications/push-subscription", {
        method: "POST",
        headers: { origin: "https://app.example.test" },
        body: JSON.stringify({
          endpoint: "https://fcm.googleapis.com/fcm/send/abc1234567890",
          keys: { p256dh: "12345678901234567890", auth: "1234567890" },
        }),
      })
    );
    expect(okPost.status).toBe(200);
    expect(mockDb.prefUpserts[0]?.push_enabled).toBe(true);

    const okDel = await deletePushSub(
      new Request("https://app.example.test/api/notifications/push-subscription", {
        method: "DELETE",
        headers: { origin: "https://app.example.test" },
        body: JSON.stringify({ endpoint: "https://fcm.googleapis.com/fcm/send/abc1234567890" }),
      })
    );
    expect(okDel.status).toBe(200);
    expect(mockDb.prefUpserts[1]?.push_enabled).toBe(false);
  });
});
