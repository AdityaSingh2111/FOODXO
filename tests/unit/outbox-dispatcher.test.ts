// tests/unit/outbox-dispatcher.test.ts
// Unit tests for Resend/Telegram HTTP adapters and outbox notification retry/failure state transitions.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  computeOutboxRetryAt,
  dispatchPendingNotifications,
} from "@/server/adapters/notifications/dispatcher";
import { sendResendEmail } from "@/server/adapters/notifications/resend.adapter";
import { sendTelegramMessage } from "@/server/adapters/notifications/telegram.adapter";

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

  return { client: mock as unknown as TypedSupabaseClient, updates };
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
    payload: { order_id: "33333333-3333-4333-8333-333333333333", order_number: "ORD-2026-0001" },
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

describe("Resend and Telegram HTTP adapters", () => {
  beforeEach(() => {
    vi.stubEnv("BREVO_API_KEY", "");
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

  it("sendResendEmail separates permanent 4xx errors from retriable 5xx/network failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(new Response(JSON.stringify({ message: "Invalid" }), { status: 422 }))
    );
    const permanentRes = await sendResendEmail({
      to: "bad@invalid",
      subject: "Test",
      html: "<p>Test</p>",
    });
    expect(permanentRes.delivered).toBe(false);
    expect(permanentRes.permanent).toBe(true);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: "Down" }), { status: 503 }))
    );
    const transientRes = await sendResendEmail({
      to: "user@example.com",
      subject: "Test",
      html: "<p>Test</p>",
    });
    expect(transientRes.delivered).toBe(false);
    expect(transientRes.permanent).toBe(false);
  });

  it("sendTelegramMessage dispatches to Bot API and classifies failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ ok: true, result: { message_id: 77 } }), { status: 200 })
        )
    );
    expect(
      await sendTelegramMessage({ chatId: "-100999888", text: "Manual UPI verification needed" })
    ).toEqual({ delivered: true, providerId: "77" });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Request timed out")));
    const netErrResult = await sendTelegramMessage({ chatId: "-100999888", text: "Alert" });
    expect(netErrResult.delivered).toBe(false);
    expect(netErrResult.permanent).toBe(false);
    expect(netErrResult.error).toContain("timed out");
  });
});

describe("dispatchPendingNotifications()", () => {
  beforeEach(() => {
    vi.stubEnv("BREVO_API_KEY", "");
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

  it("dispatches email and telegram alerts cleanly, retrying transient and failing max-attempts", async () => {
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

    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).includes("api.telegram.org")) {
        return new Response(JSON.stringify({ ok: true, result: { message_id: 99 } }), {
          status: 200,
        });
      }
      if (String(init?.body ?? "").includes("customer@example.com")) {
        return new Response(JSON.stringify({ id: "em_1" }), { status: 200 });
      }
      return new Response(JSON.stringify({ message: "Outage" }), { status: 503 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { client, updates } = createMockOutboxClient(rows, { [userId]: "customer@example.com" });
    const summary = await dispatchPendingNotifications(25, { client });

    expect(summary).toEqual({ processed: 5, sent: 2, retried: 1, failed: 2 });
    const byId = Object.fromEntries(updates.map((u) => [u.id, u.values]));
    expect(byId["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1"]?.status).toBe("sent");
    expect(byId["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2"]?.status).toBe("sent");
    expect(byId["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3"]?.status).toBe("retry");
    expect(typeof byId["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3"]?.next_attempt_at).toBe("string");
    expect(byId["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4"]?.status).toBe("failed");
    expect(byId["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5"]?.status).toBe("failed");
  });
});
