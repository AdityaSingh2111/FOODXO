// tests/unit/cron-routes.test.ts
// Unit tests covering constant-time CRON_SECRET verification and /api/cron GET/POST route handlers.

import { NextResponse } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { AppError } from "@/lib/errors/app-error";
import { verifyCronAuthorization } from "@/server/auth/cron";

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
    expect(unauthRes.headers.get("Cache-Control")).toBe("no-store");

    const authRes = await POST(
      new Request("https://example.com/api/cron/expire-orders", {
        method: "POST",
        headers: { Authorization: "Bearer route-secret-token-xyz" },
      })
    );
    expect(authRes.status).toBe(200);
    expect(authRes.headers.get("Cache-Control")).toBe("no-store");
    const body = (await authRes.json()) as {
      ok: boolean;
      processed: number;
      expiredCount: number;
      expiredOrderIds: string[];
      durationMs: number;
    };
    expect(body).toMatchObject({
      ok: true,
      processed: 2,
      expiredCount: 2,
      expiredOrderIds: ["id-1", "id-2"],
    });
    expect(typeof body.durationMs).toBe("number");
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

    const { GET, POST } = await import("@/app/api/cron/dispatch-notifications/route");

    const okRes = await POST(
      new Request("https://example.com/api/cron/dispatch-notifications", {
        method: "POST",
        headers: { Authorization: "Bearer route-secret-token-xyz" },
      })
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Cache-Control")).toBe("no-store");
    const okBody = (await okRes.json()) as Record<string, unknown>;
    expect(okBody).toMatchObject({ ok: true, processed: 3, sent: 2, retried: 1, failed: 0 });
    expect(typeof okBody.durationMs).toBe("number");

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
