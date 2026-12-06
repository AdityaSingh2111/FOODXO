// tests/unit/security-guards.test.ts
// Unit tests for Upstash REST rate limits, Turnstile siteverify, Origin guards, and CRON_SECRET auth.

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/domains/location/geocoding.service", () => ({
  searchLocationsByQuery: vi.fn().mockResolvedValue([]),
  reverseGeocodeCoordinates: vi.fn().mockResolvedValue({ areaLabel: "Demo" }),
}));

import { GET as locationSearchGet } from "@/app/api/location/search/route";
import { POST as kycUploadPost } from "@/app/api/partner/kyc-upload/route";
import { AppError } from "@/lib/errors/app-error";
import { verifyAuthAttemptAction } from "@/server/actions/auth.actions";
import { assertCronAuthorized } from "@/server/security/cron-auth";
import { assertSameOriginRequest } from "@/server/security/origin-guard";
import {
  buildRateLimitHeaders,
  checkRateLimit,
  resetInMemoryRateLimitStore,
} from "@/server/security/rate-limit";
import { extractClientIpFromHeaders } from "@/server/security/request-meta";
import { resolveAuthCaptchaToken, verifyTurnstileToken } from "@/server/security/turnstile";

describe("Prompt 31-B Rate Limiting, Turnstile, Origin & Cron Security", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    resetInMemoryRateLimitStore();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("executes Upstash REST pipeline atomically, computes Retry-After 429 headers, and fails open cleanly on outages", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.upstash.test");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "upstash-secret-token");
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ result: 30 }, { result: 1 }, { result: 42 }]), {
          status: 200,
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ result: 31 }, { result: 1 }, { result: 42 }]), {
          status: 200,
        })
      )
      .mockRejectedValueOnce(new Error("Connection refused"));
    vi.stubGlobal("fetch", fetchMock);

    const allowedRes = await checkRateLimit({
      key: "loc:ip:1.2.3.4",
      limit: 30,
      windowSeconds: 60,
    });
    expect(allowedRes).toMatchObject({ allowed: true, remaining: 0, retryAfterSeconds: 0 });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://redis.upstash.test/pipeline");

    const blockedRes = await checkRateLimit({
      key: "loc:ip:1.2.3.4",
      limit: 30,
      windowSeconds: 60,
    });
    expect(blockedRes).toMatchObject({ allowed: false, remaining: 0, retryAfterSeconds: 42 });
    expect(buildRateLimitHeaders(blockedRes, 30)).toMatchObject({
      "X-RateLimit-Limit": "30",
      "X-RateLimit-Remaining": "0",
      "Retry-After": "42",
    });

    const failOpenRes = await checkRateLimit({
      key: "checkout:user:u1",
      limit: 10,
      windowSeconds: 300,
    });
    expect(failOpenRes.allowed).toBe(true);
    const logs = stderrSpy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logs).toContain("rate_limit_upstash_network_error");
    expect(logs).not.toContain("upstash-secret-token");
  });

  it("extracts proxy client IPs and enforces in-memory sliding window auth limits", async () => {
    const ip = extractClientIpFromHeaders(
      new Headers({ "x-vercel-forwarded-for": "203.0.113.10, 10.0.0.1" })
    );
    expect(ip).toBe("203.0.113.10");
    expect(extractClientIpFromHeaders(new Headers())).toBe("unknown");

    for (let i = 0; i < 10; i++) {
      const res = await verifyAuthAttemptAction({ flow: "login", email: "diner@example.com" });
      expect(res.ok).toBe(true);
    }
    const throttled = await verifyAuthAttemptAction({ flow: "login", email: "diner@example.com" });
    expect(throttled.ok).toBe(false);
    if (!throttled.ok) {
      expect(throttled.error.code).toBe("RATE_LIMITED");
    }
  });

  it("verifies Cloudflare Turnstile siteverify tokens strictly when configured and allows unset local dev/test", async () => {
    await expect(verifyTurnstileToken({ token: "" })).resolves.toBeUndefined();

    vi.stubEnv("TURNSTILE_SECRET_KEY", "turnstile-secret-123");
    await expect(verifyTurnstileToken({ token: "" })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, hostname: "foodxo.in", action: "login" }), {
          status: 200,
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: false, "error-codes": ["invalid-input-response"] }),
          {
            status: 200,
          }
        )
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      verifyTurnstileToken({
        token: "valid-token",
        remoteIp: "203.0.113.9",
        expectedAction: "login",
      })
    ).resolves.toBeUndefined();

    await expect(
      verifyTurnstileToken({ token: "bad-token", expectedAction: "login" })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

    // When SUPABASE_AUTH_CAPTCHA_ENABLED=true, resolveAuthCaptchaToken passes single-use tokens
    // straight through without double-consuming them via siteverify.
    vi.stubEnv("SUPABASE_AUTH_CAPTCHA_ENABLED", "true");
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "1x00000000000000000000AA");
    const passthroughFetchSpy = vi.fn();
    vi.stubGlobal("fetch", passthroughFetchSpy);

    await expect(
      resolveAuthCaptchaToken({ token: "  ", expectedAction: "login" })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(
      resolveAuthCaptchaToken({ token: " cf-token-123 ", expectedAction: "login" })
    ).resolves.toBe("cf-token-123");
    expect(passthroughFetchSpy).not.toHaveBeenCalled();
  });

  it("enforces same-origin POST headers and timing-safe CRON_SECRET Bearer auth", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://foodxo.in");

    expect(() =>
      assertSameOriginRequest(
        new Request("https://foodxo.in/api/partner/kyc-upload", {
          method: "POST",
          headers: { Origin: "https://foodxo.in" },
        })
      )
    ).not.toThrow();

    expect(() =>
      assertSameOriginRequest(
        new Request("https://foodxo.in/api/partner/kyc-upload", {
          method: "POST",
          headers: { Referer: "https://foodxo.in/partner/apply" },
        })
      )
    ).not.toThrow();

    expect(() =>
      assertSameOriginRequest(
        new Request("https://foodxo.in/api/partner/kyc-upload", {
          method: "POST",
          headers: { Origin: "https://attacker.example" },
        })
      )
    ).toThrowError(AppError);

    expect(() =>
      assertSameOriginRequest(
        new Request("https://foodxo.in/api/partner/kyc-upload", {
          method: "POST",
          headers: { "Sec-Fetch-Site": "cross-site" },
        })
      )
    ).toThrowError(AppError);

    vi.stubEnv("CRON_SECRET", "");
    try {
      assertCronAuthorized(
        new Request("https://foodxo.in/api/cron/expire-orders", {
          headers: { Authorization: "Bearer anything" },
        })
      );
      expect.unreachable("Should fail closed when CRON_SECRET is unset");
    } catch (err) {
      expect((err as AppError).code).toBe("UNAUTHORIZED");
      expect((err as AppError).details?.unconfigured).toBe(true);
    }
  });

  it("throttles /api/location/search with HTTP 429 + Retry-After and blocks cross-origin uploads with 403", async () => {
    for (let i = 0; i < 30; i++) {
      const req = new NextRequest("https://foodxo.in/api/location/search?q=indiranagar", {
        headers: { "x-vercel-forwarded-for": "198.51.100.25" },
      });
      const res = await locationSearchGet(req);
      expect(res.status).toBe(200);
    }

    const blockedReq = new NextRequest("https://foodxo.in/api/location/search?q=indiranagar", {
      headers: { "x-vercel-forwarded-for": "198.51.100.25" },
    });
    const blockedRes = await locationSearchGet(blockedReq);
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.headers.get("Retry-After")).toBeTruthy();
    expect(blockedRes.headers.get("X-RateLimit-Remaining")).toBe("0");

    const crossOriginReq = new Request("https://foodxo.in/api/partner/kyc-upload", {
      method: "POST",
      headers: { Origin: "https://evil-site.example" },
    });
    const crossOriginRes = await kycUploadPost(crossOriginReq);
    expect(crossOriginRes.status).toBe(403);
  });
});
