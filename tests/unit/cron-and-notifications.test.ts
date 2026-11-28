// tests/unit/cron-and-notifications.test.ts
// Unit tests covering constant-time CRON_SECRET verification, Resend/Telegram adapters,
// outbox notification retry/failure state transitions, and cron route handlers.

import { NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { AppError } from "@/lib/errors/app-error";
import {
  computeOutboxRetryAt,
  dispatchPendingNotifications,
} from "@/server/adapters/notifications/dispatcher";
import { sendResendEmail } from "@/server/adapters/notifications/resend.adapter";
import { sendTelegramMessage } from "@/server/adapters/notifications/telegram.adapter";
import { verifyCronAuthorization } from "@/server/auth/cron";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

interface UpdateRecord {
  readonly id: string;
  readonly values: Record<string, unknown>;
}

function createMockOutboxClient(
  claimedRows: readonly Tables<"notification_outbox">[],
  emailByUserId: Readonly<Record<string, string | null>> = {}
): {
  readonly client: TypedSupabaseClient;
  readonly updates: UpdateRecord[];
} {
  const updates: UpdateRecord[] = [];

  const mock = {
    rpc: vi.fn().mockResolvedValue({ data: claimedRows, error: null }),
    from: vi.fn().mockReturnValue({
      update: (values: Record<string, unknown>) => ({
        eq: async (_col: string, id: string) => {
          updates.push({ id, values });
          return { data: null, error: null };
        },
      }),
    }),
    auth: {
      admin: {
        getUserById: vi.fn(async (userId: string) => ({
          data: {
            user: emailByUserId[userId] ? { id: userId, email: emailByUserId[userId] } : null,
          },
          error: emailByUserId[userId] ? null : { message: "Not found" },
        })),
      },
    },
  };

  // Safe test double implementing the subset of TypedSupabaseClient methods used by dispatcher.ts.
  return {
    client: mock as unknown as TypedSupabaseClient,
    updates,
  };
}

function makeOutboxRow(
  overrides: Partial<Tables<"notification_outbox">> = {}
): Tables<"notification_outbox"> {
  const now = new Date().toISOString();
  return {
    id: "11111111-1111-4111-8111-111111111111",
    channel: "email",
    recipient: "22222222-2222-4222-8222-222222222222",
    template_key: "order_expired",
    payload: {
      order_id: "33333333-3333-4333-8333-333333333333",
      order_number: "ORD-2026-0001",
    },
    idempotency_key: "notify-order-expired:33333333",
    status: "processing",
    attempts: 1,
    next_attempt_at: now,
    sent_at: null,
    last_error: null,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

describe("verifyCronAuthorization()", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("allows matching Bearer CRON_SECRET tokens", () => {
    vi.stubEnv("CRON_SECRET", "super-secret-cron-token-12345");
    const req = new Request("https://example.com/api/cron/expire-orders", {
      headers: { Authorization: "Bearer super-secret-cron-token-12345" },
    });

    expect(() => verifyCronAuthorization(req)).not.toThrow();
  });

  it("throws UNAUTHORIZED when Authorization header is missing or malformed", () => {
    vi.stubEnv("CRON_SECRET", "super-secret-cron-token-12345");

    expect(() =>
      verifyCronAuthorization(new Request("https://example.com/api/cron/expire-orders"))
    ).toThrowError(AppError);

    expect(() =>
      verifyCronAuthorization(
        new Request("https://example.com/api/cron/expire-orders", {
          headers: { Authorization: "Basic dXNlcjpwYXNz" },
        })
      )
    ).toThrowError(AppError);
  });

  it("rejects mismatched tokens of same and different byte lengths", () => {
    vi.stubEnv("CRON_SECRET", "secret-token-alpha");

    try {
      verifyCronAuthorization(
        new Request("https://example.com/api/cron/expire-orders", {
          headers: { Authorization: "Bearer secret-token-bravo" },
        })
      );
      expect.unreachable("Should reject equal-length mismatch");
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("UNAUTHORIZED");
    }

    try {
      verifyCronAuthorization(
        new Request("https://example.com/api/cron/expire-orders", {
          headers: { Authorization: "Bearer short" },
        })
      );
      expect.unreachable("Should reject length mismatch");
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("UNAUTHORIZED");
    }
  });

  it("fails closed with UNAUTHORIZED when CRON_SECRET is unset", () => {
    vi.stubEnv("CRON_SECRET", "");

    try {
      verifyCronAuthorization(
        new Request("https://example.com/api/cron/expire-orders", {
          headers: { Authorization: "Bearer anything" },
        })
      );
      expect.unreachable("Should reject when CRON_SECRET is missing");
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("UNAUTHORIZED");
    }
  });
});

describe("Resend and Telegram HTTP adapters", () => {
  beforeEach(() => {
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    vi.stubEnv("RESEND_FROM_EMAIL", "orders@example.com");
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "123456:telegram-test-token");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sendResendEmail posts expected JSON and returns delivered on 200", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "email_abc123" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendResendEmail({
      to: "customer@example.com",
      subject: "Order Expired",
      html: "<p>Expired</p>",
      text: "Expired",
    });

    expect(result).toEqual({ delivered: true, providerId: "email_abc123" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("sendResendEmail distinguishes permanent 4xx errors from retriable 5xx/network failures", async () => {
    const permanentMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: "Invalid recipient domain" }), {
        status: 422,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", permanentMock);

    const permanentRes = await sendResendEmail({
      to: "bad@invalid",
      subject: "Test",
      html: "<p>Test</p>",
    });
    expect(permanentRes.delivered).toBe(false);
    expect(permanentRes.permanent).toBe(true);

    const transientMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: "Upstream error" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", transientMock);

    const transientRes = await sendResendEmail({
      to: "user@example.com",
      subject: "Test",
      html: "<p>Test</p>",
    });
    expect(transientRes.delivered).toBe(false);
    expect(transientRes.permanent).toBe(false);
  });

  it("sendTelegramMessage dispatches to Bot API and classifies failures", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, result: { message_id: 77 } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const okResult = await sendTelegramMessage({
      chatId: "-100999888",
      text: "Manual UPI verification needed",
    });
    expect(okResult).toEqual({ delivered: true, providerId: "77" });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Request timed out")));
    const netErrResult = await sendTelegramMessage({
      chatId: "-100999888",
      text: "Alert",
    });
    expect(netErrResult.delivered).toBe(false);
    expect(netErrResult.permanent).toBe(false);
    expect(netErrResult.error).toContain("timed out");
  });
});

describe("dispatchPendingNotifications()", () => {
  beforeEach(() => {
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    vi.stubEnv("RESEND_FROM_EMAIL", "orders@example.com");
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "123456:telegram-test-token");
    vi.stubEnv("TELEGRAM_ADMIN_CHAT_ID", "-100424242");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("computes exponential backoff 2^attempts * 60 seconds", () => {
    const baseMs = Date.UTC(2026, 10, 29, 0, 0, 0);
    expect(computeOutboxRetryAt(1, baseMs).toISOString()).toBe("2026-11-29T00:02:00.000Z");
    expect(computeOutboxRetryAt(2, baseMs).toISOString()).toBe("2026-11-29T00:04:00.000Z");
    expect(computeOutboxRetryAt(3, baseMs).toISOString()).toBe("2026-11-29T00:08:00.000Z");
  });

  it("dispatches email (by user UUID) and telegram alerts cleanly, retrying transient and failing max-attempts", async () => {
    const userId = "22222222-2222-4222-8222-222222222222";
    const rows: Tables<"notification_outbox">[] = [
      makeOutboxRow({
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
        channel: "email",
        recipient: userId,
        template_key: "order_expired",
        attempts: 1,
      }),
      makeOutboxRow({
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
        channel: "telegram",
        recipient: "admin_ops",
        template_key: "admin_manual_upi_verification_needed",
        payload: { order_number: "ORD-2026-0002", amount_paise: 24500 },
        attempts: 2,
      }),
      makeOutboxRow({
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3",
        channel: "email",
        recipient: "retry@example.com",
        attempts: 2,
      }),
      makeOutboxRow({
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4",
        channel: "email",
        recipient: "exhausted@example.com",
        attempts: 5,
      }),
      makeOutboxRow({
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5",
        channel: "whatsapp",
        recipient: "+919876543210",
        attempts: 1,
      }),
    ];

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "em_1" }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, result: { message_id: 99 } }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Temporary outage" }), { status: 503 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Temporary outage" }), { status: 503 })
      );
    vi.stubGlobal("fetch", fetchMock);

    const { client, updates } = createMockOutboxClient(rows, {
      [userId]: "customer@example.com",
    });

    const summary = await dispatchPendingNotifications(25, { client });

    expect(summary).toEqual({
      processed: 5,
      sent: 2,
      retried: 1,
      failed: 2,
    });

    const byId = Object.fromEntries(updates.map((u) => [u.id, u.values]));
    expect(byId["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1"]?.status).toBe("sent");
    expect(byId["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2"]?.status).toBe("sent");
    expect(byId["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3"]?.status).toBe("retry");
    expect(typeof byId["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3"]?.next_attempt_at).toBe("string");
    expect(byId["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4"]?.status).toBe("failed");
    expect(byId["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5"]?.status).toBe("failed");
  });
});

describe("Cron API Route Handlers", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.clearAllMocks();
  });

  it("expire-orders route rejects unauthorized requests (401) and executes authorized runs (200)", async () => {
    vi.stubEnv("CRON_SECRET", "route-secret-token-xyz");
    const expireSpy = vi.fn().mockResolvedValue({
      expired_count: 2,
      expired_order_ids: ["id-1", "id-2"],
    });
    vi.doMock("@/server/domains/orders/orders.service", () => ({
      expireUnpaidOrders: expireSpy,
    }));

    const { GET, POST } = await import("@/app/api/cron/expire-orders/route");

    const unauthRes = await GET(new Request("https://example.com/api/cron/expire-orders"));
    expect(unauthRes).toBeInstanceOf(NextResponse);
    expect(unauthRes.status).toBe(401);

    const authRes = await POST(
      new Request("https://example.com/api/cron/expire-orders", {
        method: "POST",
        headers: { Authorization: "Bearer route-secret-token-xyz" },
      })
    );
    expect(authRes.status).toBe(200);
    const body = (await authRes.json()) as {
      ok: boolean;
      expiredCount: number;
      expiredOrderIds: string[];
    };
    expect(body).toEqual({
      ok: true,
      expiredCount: 2,
      expiredOrderIds: ["id-1", "id-2"],
    });
    expect(expireSpy).toHaveBeenCalledTimes(1);
  });

  it("dispatch-notifications route enforces CRON_SECRET and sanitizes downstream failures", async () => {
    vi.stubEnv("CRON_SECRET", "route-secret-token-xyz");
    const dispatchSpy = vi
      .fn()
      .mockResolvedValueOnce({ processed: 3, sent: 2, retried: 1, failed: 0 })
      .mockRejectedValueOnce(new Error("SENSITIVE_DB_CONNECTION_STRING"));
    vi.doMock("@/server/adapters/notifications/dispatcher", () => ({
      dispatchPendingNotifications: dispatchSpy,
    }));

    const { GET } = await import("@/app/api/cron/dispatch-notifications/route");

    const okRes = await GET(
      new Request("https://example.com/api/cron/dispatch-notifications", {
        headers: { Authorization: "Bearer route-secret-token-xyz" },
      })
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({
      ok: true,
      processed: 3,
      sent: 2,
      retried: 1,
      failed: 0,
    });

    const errRes = await GET(
      new Request("https://example.com/api/cron/dispatch-notifications", {
        headers: { Authorization: "Bearer route-secret-token-xyz" },
      })
    );
    expect(errRes.status).toBe(500);
    const errBody = (await errRes.json()) as { ok: boolean; error: string };
    expect(errBody).toEqual({ ok: false, error: "Internal server error." });
    expect(errBody.error).not.toContain("SENSITIVE_DB_CONNECTION_STRING");
  });
});
