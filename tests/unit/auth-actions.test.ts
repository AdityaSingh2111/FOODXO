// tests/unit/auth-actions.test.ts
// Unit tests for signOutAction, requestPasswordResetAction, resendVerificationEmailAction, and updatePasswordAction.

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  redirectMock,
  signOutMock,
  resetPasswordForEmailMock,
  resendMock,
  getUserMock,
  updateUserMock,
  createServerSupabaseClientMock,
  enforceRateLimitMock,
  verifyTurnstileMock,
} = vi.hoisted(() => ({
  redirectMock: vi.fn((url: string): never => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  signOutMock: vi.fn(),
  resetPasswordForEmailMock: vi.fn(),
  resendMock: vi.fn(),
  getUserMock: vi.fn(),
  updateUserMock: vi.fn(),
  createServerSupabaseClientMock: vi.fn(),
  enforceRateLimitMock: vi.fn(),
  verifyTurnstileMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("@/server/data/supabase/server", () => ({
  createServerSupabaseClient: createServerSupabaseClientMock,
}));

vi.mock("@/server/security/rate-limit", () => ({
  enforceActionRateLimit: enforceRateLimitMock,
}));

vi.mock("@/server/security/turnstile", () => ({
  verifyTurnstileToken: verifyTurnstileMock,
}));

vi.mock("@/server/security/request-meta", () => ({
  readRequestHeadersSafe: vi.fn(async () => new Headers({ host: "localhost:3000" })),
  extractClientIpFromHeaders: vi.fn(() => "127.0.0.1"),
  hashRateLimitIdentifier: vi.fn((v: string) => `hash:${v}`),
}));

import {
  requestPasswordResetAction,
  resendVerificationEmailAction,
  signOutAction,
  updatePasswordAction,
} from "@/server/actions/auth.actions";

describe("auth.actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    enforceRateLimitMock.mockResolvedValue(undefined);
    verifyTurnstileMock.mockResolvedValue(undefined);
    createServerSupabaseClientMock.mockResolvedValue({
      auth: {
        signOut: signOutMock,
        resetPasswordForEmail: resetPasswordForEmailMock,
        resend: resendMock,
        getUser: getUserMock,
        updateUser: updateUserMock,
      },
    });
  });

  it("signs out and redirects to /auth/login?reason=signed_out even if signOut rejects", async () => {
    signOutMock.mockResolvedValueOnce({ error: null });
    await expect(signOutAction()).rejects.toThrow("NEXT_REDIRECT:/auth/login?reason=signed_out");

    signOutMock.mockRejectedValueOnce(new Error("network error"));
    await expect(signOutAction()).rejects.toThrow("NEXT_REDIRECT:/auth/login?reason=signed_out");
  });

  it("requestPasswordResetAction verifies Turnstile, rate-limits, and calls resetPasswordForEmail", async () => {
    resetPasswordForEmailMock.mockResolvedValueOnce({ error: null });

    const res = await requestPasswordResetAction({
      email: "diner@example.com",
      turnstileToken: "cf-token",
    });

    expect(res).toEqual({ ok: true, data: { sent: true } });
    expect(enforceRateLimitMock).toHaveBeenCalledTimes(2);
    expect(verifyTurnstileMock).toHaveBeenCalledWith({
      token: "cf-token",
      remoteIp: "127.0.0.1",
      expectedAction: "password_reset",
    });
    expect(resetPasswordForEmailMock).toHaveBeenCalledWith("diner@example.com", {
      redirectTo: "http://localhost:3000/auth/callback?next=%2Fauth%2Freset-password",
    });
  });

  it("resendVerificationEmailAction rate-limits and calls supabase.auth.resend", async () => {
    resendMock.mockResolvedValueOnce({ error: null });

    const res = await resendVerificationEmailAction({ email: "new@example.com" });

    expect(res).toEqual({ ok: true, data: { sent: true } });
    expect(enforceRateLimitMock).toHaveBeenCalledTimes(2);
    expect(resendMock).toHaveBeenCalledWith({
      type: "signup",
      email: "new@example.com",
      options: { emailRedirectTo: "http://localhost:3000/auth/callback" },
    });
  });

  it("updatePasswordAction requires active session and updates password", async () => {
    getUserMock.mockResolvedValueOnce({ data: { user: null }, error: null });
    const unauth = await updatePasswordAction({ password: "NewStrongPassword1!" });
    expect(unauth.ok).toBe(false);

    getUserMock.mockResolvedValueOnce({ data: { user: { id: "u-1" } }, error: null });
    updateUserMock.mockResolvedValueOnce({ error: null });
    const ok = await updatePasswordAction({ password: "NewStrongPassword1!" });
    expect(ok).toEqual({ ok: true, data: { updated: true } });
    expect(updateUserMock).toHaveBeenCalledWith({ password: "NewStrongPassword1!" });
  });
});
