// tests/unit/auth-callback.test.ts
// Unit tests verifying PKCE/OAuth callback code exchange, MFA step-up routing, and open-redirect blocking.

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { exchangePkceMock, verifyOtpMock } = vi.hoisted(() => ({
  exchangePkceMock: vi.fn(),
  verifyOtpMock: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({
  exchangePkceCodeAndCheckAal: exchangePkceMock,
  verifyEmailOtpAndCheckAal: verifyOtpMock,
}));

import { GET } from "@/app/auth/callback/route";

describe("GET /auth/callback safe redirect & OAuth handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects failed or error callbacks cleanly to /auth/login", async () => {
    const reqWithError = new NextRequest("http://localhost:3000/auth/callback?error=access_denied");
    const res1 = await GET(reqWithError);
    expect(res1.headers.get("location")).toBe(
      "http://localhost:3000/auth/login?error=auth_callback_failed"
    );
    expect(exchangePkceMock).not.toHaveBeenCalled();

    exchangePkceMock.mockResolvedValueOnce({ ok: false });
    const reqBadCode = new NextRequest("http://localhost:3000/auth/callback?code=bad-code");
    const res2 = await GET(reqBadCode);
    expect(res2.headers.get("location")).toBe(
      "http://localhost:3000/auth/login?error=auth_callback_failed"
    );
  });

  it("blocks open-redirect payloads and forwards safe next paths", async () => {
    exchangePkceMock.mockResolvedValue({ ok: true, requiresMfa: false });

    const reqEvil = new NextRequest(
      "http://localhost:3000/auth/callback?code=pkce-1&next=https%3A%2F%2Fevil.com"
    );
    const resEvil = await GET(reqEvil);
    expect(resEvil.headers.get("location")).toBe("http://localhost:3000/");

    const reqProtoEvil = new NextRequest(
      "http://localhost:3000/auth/callback?code=pkce-2&next=%2F%2Fevil.com"
    );
    const resProtoEvil = await GET(reqProtoEvil);
    expect(resProtoEvil.headers.get("location")).toBe("http://localhost:3000/");

    const reqSafe = new NextRequest(
      "http://localhost:3000/auth/callback?code=pkce-3&next=%2Fcheckout%3FkitchenId%3D123"
    );
    const resSafe = await GET(reqSafe);
    expect(resSafe.headers.get("location")).toBe("http://localhost:3000/checkout?kitchenId=123");
  });

  it("routes AAL1 MFA accounts to /auth/mfa while preserving sanitized next", async () => {
    exchangePkceMock.mockResolvedValueOnce({ ok: true, requiresMfa: true });
    const reqAdmin = new NextRequest(
      "http://localhost:3000/auth/callback?code=pkce-4&next=%2Fadmin%2Fpayments"
    );
    const resAdmin = await GET(reqAdmin);
    expect(resAdmin.headers.get("location")).toBe(
      "http://localhost:3000/auth/mfa?next=%2Fadmin%2Fpayments"
    );
  });

  it("verifies cross-device token_hash + type OTP callbacks and rejects invalid OTP types", async () => {
    verifyOtpMock.mockResolvedValueOnce({ ok: true, requiresMfa: false });
    const reqRecovery = new NextRequest(
      "http://localhost:3000/auth/callback?token_hash=hash-123&type=recovery&next=%2Fauth%2Freset-password"
    );
    const resRecovery = await GET(reqRecovery);
    expect(verifyOtpMock).toHaveBeenCalledWith("hash-123", "recovery");
    expect(resRecovery.headers.get("location")).toBe("http://localhost:3000/auth/reset-password");

    const reqInvalidType = new NextRequest(
      "http://localhost:3000/auth/callback?token_hash=hash-123&type=unknown_type"
    );
    const resInvalidType = await GET(reqInvalidType);
    expect(resInvalidType.headers.get("location")).toBe(
      "http://localhost:3000/auth/login?error=auth_callback_failed"
    );
  });
});
