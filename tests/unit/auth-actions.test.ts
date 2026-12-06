// tests/unit/auth-actions.test.ts
// Unit tests for signOutAction, requestPasswordResetAction, resendVerificationEmailAction, and updatePasswordAction.

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  redirectMock,
  signOutMock,
  signInWithPasswordMock,
  signUpMock,
  resetPasswordForEmailMock,
  resendMock,
  getUserMock,
  updateUserMock,
  listFactorsMock,
  getAalMock,
  profileMaybeSingleMock,
  extractIpMock,
  createServerSupabaseClientMock,
  enforceRateLimitMock,
  verifyTurnstileMock,
  resolveAuthCaptchaTokenMock,
  assertPasswordNotBreachedMock,
} = vi.hoisted(() => ({
  redirectMock: vi.fn((url: string): never => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  signOutMock: vi.fn(),
  signInWithPasswordMock: vi.fn(),
  signUpMock: vi.fn(),
  resetPasswordForEmailMock: vi.fn(),
  resendMock: vi.fn(),
  getUserMock: vi.fn(),
  updateUserMock: vi.fn(),
  listFactorsMock: vi.fn(),
  getAalMock: vi.fn(),
  profileMaybeSingleMock: vi.fn(),
  extractIpMock: vi.fn(() => "127.0.0.1"),
  createServerSupabaseClientMock: vi.fn(),
  enforceRateLimitMock: vi.fn(),
  verifyTurnstileMock: vi.fn(),
  resolveAuthCaptchaTokenMock: vi.fn(),
  assertPasswordNotBreachedMock: vi.fn(),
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
  resolveAuthCaptchaToken: resolveAuthCaptchaTokenMock,
}));

vi.mock("@/server/security/pwned-password", () => ({
  assertPasswordNotBreached: assertPasswordNotBreachedMock,
}));

vi.mock("@/server/security/request-meta", () => ({
  readRequestHeadersSafe: vi.fn(async () => new Headers({ host: "localhost:3000" })),
  extractClientIpFromHeaders: extractIpMock,
  hashRateLimitIdentifier: vi.fn((v: string) => `hash:${v}`),
}));

import {
  requestPasswordResetAction,
  resendVerificationEmailAction,
  signInWithPasswordAction,
  signOutAction,
  signUpWithEmailAction,
  updatePasswordAction,
} from "@/server/actions/auth.actions";

describe("auth.actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    extractIpMock.mockReturnValue("127.0.0.1");
    enforceRateLimitMock.mockResolvedValue(undefined);
    verifyTurnstileMock.mockResolvedValue(undefined);
    resolveAuthCaptchaTokenMock.mockResolvedValue(undefined);
    assertPasswordNotBreachedMock.mockResolvedValue(undefined);
    listFactorsMock.mockResolvedValue({ data: { totp: [], all: [] }, error: null });
    getAalMock.mockResolvedValue({
      data: { currentLevel: "aal1", nextLevel: "aal1" },
      error: null,
    });
    profileMaybeSingleMock.mockResolvedValue({ data: { is_active: true }, error: null });
    signOutMock.mockResolvedValue({ error: null });
    createServerSupabaseClientMock.mockResolvedValue({
      auth: {
        signOut: signOutMock,
        signInWithPassword: signInWithPasswordMock,
        signUp: signUpMock,
        resetPasswordForEmail: resetPasswordForEmailMock,
        resend: resendMock,
        getUser: getUserMock,
        updateUser: updateUserMock,
        mfa: {
          listFactors: listFactorsMock,
          getAuthenticatorAssuranceLevel: getAalMock,
        },
      },
      from: vi.fn(() => ({
        select: () => ({
          eq: () => ({
            maybeSingle: profileMaybeSingleMock,
          }),
        }),
      })),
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
    expect(verifyTurnstileMock).not.toHaveBeenCalled();
    expect(resolveAuthCaptchaTokenMock).toHaveBeenCalledWith({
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

  it("resendVerificationEmailAction logs and surfaces Supabase SMTP/provider delivery errors", async () => {
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      resendMock.mockResolvedValueOnce({
        error: {
          status: 500,
          code: "unexpected_failure",
          message: "Error sending confirmation email: SMTP 535 Authentication failed",
        },
      });

      const smtpRes = await resendVerificationEmailAction({ email: "diner@example.com" });

      expect(smtpRes.ok).toBe(false);
      if (!smtpRes.ok) {
        expect(smtpRes.error.code).toBe("INTERNAL_ERROR");
        expect(smtpRes.error.message).toMatch(/delivery error/i);
      }
      expect(stderrSpy).toHaveBeenCalledTimes(1);
      const loggedLine = String(stderrSpy.mock.calls[0]?.[0] ?? "");
      expect(loggedLine).toContain("auth_email_delivery_failed");
      expect(loggedLine).toContain("unexpected_failure");
      expect(loggedLine).toContain("SMTP 535 Authentication failed");
      expect(loggedLine).toContain('"emailHash":"hash:diner@example.com"');
      expect(loggedLine).not.toContain('"email"');

      resendMock.mockResolvedValueOnce({
        error: {
          status: 429,
          code: "over_email_send_rate_limit",
          message: "For security purposes, you can only request this after 42 seconds.",
        },
      });
      const rateRes = await resendVerificationEmailAction({ email: "diner@example.com" });
      expect(rateRes.ok).toBe(false);
      if (!rateRes.ok) {
        expect(rateRes.error.code).toBe("RATE_LIMITED");
        expect(rateRes.error.message).toBe(
          "Please wait 42 seconds before requesting another email."
        );
        expect(rateRes.error.details).toEqual({ retryAfterSeconds: 42 });
      }

      resendMock.mockResolvedValueOnce({
        error: {
          status: 422,
          code: "email_provider_disabled",
          message: "Email signups are disabled",
        },
      });
      const disabledRes = await resendVerificationEmailAction({ email: "diner@example.com" });
      expect(disabledRes.ok).toBe(false);
      if (!disabledRes.ok) {
        expect(disabledRes.error.code).toBe("INTERNAL_ERROR");
        expect(disabledRes.error.message).toMatch(/currently unavailable/i);
      }

      resendMock.mockRejectedValueOnce(new Error("connect ECONNREFUSED 127.0.0.1:54321"));
      const transportRes = await resendVerificationEmailAction({ email: "diner@example.com" });
      expect(transportRes.ok).toBe(false);
      if (!transportRes.ok) {
        expect(transportRes.error.code).toBe("INTERNAL_ERROR");
      }

      resendMock.mockResolvedValueOnce({
        error: {
          status: 400,
          code: "user_not_found",
          message: "User not found",
        },
      });
      const unknownRes = await resendVerificationEmailAction({ email: "ghost@example.com" });
      expect(unknownRes).toEqual({ ok: true, data: { sent: true } });
    } finally {
      stderrSpy.mockRestore();
    }
  });

  it("updatePasswordAction requires active session, enforces AAL2 when enrolled, revokes other sessions, and rejects spaces-only", async () => {
    const spacesRes = await updatePasswordAction({ password: "        " });
    expect(spacesRes.ok).toBe(false);

    getUserMock.mockResolvedValueOnce({ data: { user: null }, error: null });
    const unauth = await updatePasswordAction({ password: "NewStrongPassword1!" });
    expect(unauth.ok).toBe(false);

    getUserMock.mockResolvedValueOnce({ data: { user: { id: "u-mfa" } }, error: null });
    listFactorsMock.mockResolvedValueOnce({
      data: { totp: [{ id: "f-1", status: "verified" }], all: [] },
      error: null,
    });
    getAalMock.mockResolvedValueOnce({
      data: { currentLevel: "aal1", nextLevel: "aal2" },
      error: null,
    });
    const mfaRequired = await updatePasswordAction({ password: "NewStrongPassword1!" });
    expect(mfaRequired.ok).toBe(false);
    if (!mfaRequired.ok) {
      expect(mfaRequired.error.code).toBe("MFA_REQUIRED");
    }

    getUserMock.mockResolvedValueOnce({ data: { user: { id: "u-1" } }, error: null });
    updateUserMock.mockResolvedValueOnce({ error: null });
    const ok = await updatePasswordAction({ password: "NewStrongPassword1!" });
    expect(ok).toEqual({ ok: true, data: { updated: true } });
    expect(updateUserMock).toHaveBeenCalledWith({ password: "NewStrongPassword1!" });
    expect(signOutMock).toHaveBeenCalledWith({ scope: "others" });
  });

  it("signInWithPasswordAction enforces Turnstile, rate limits, active profile check, and unconfirmed details", async () => {
    signInWithPasswordMock.mockResolvedValueOnce({
      data: { user: null },
      error: { code: "email_not_confirmed", message: "Email not confirmed" },
    });
    const unconfirmed = await signInWithPasswordAction({
      email: "diner@example.com",
      password: "Password1!",
      turnstileToken: "cf-tok",
    });
    expect(unconfirmed.ok).toBe(false);
    if (!unconfirmed.ok) {
      expect(unconfirmed.error.code).toBe("FORBIDDEN");
      expect(unconfirmed.error.details).toEqual({ reason: "email_not_confirmed" });
    }

    signInWithPasswordMock.mockResolvedValueOnce({
      data: { user: { id: "u-disabled" } },
      error: null,
    });
    profileMaybeSingleMock.mockResolvedValueOnce({ data: { is_active: false }, error: null });
    const disabled = await signInWithPasswordAction({
      email: "banned@example.com",
      password: "Password1!",
    });
    expect(disabled.ok).toBe(false);
    if (!disabled.ok) {
      expect(disabled.error.code).toBe("FORBIDDEN");
    }
    expect(signOutMock).toHaveBeenCalled();

    extractIpMock.mockReturnValueOnce("unknown");
    signInWithPasswordMock.mockResolvedValueOnce({
      data: { user: { id: "u-admin" } },
      error: null,
    });
    getAalMock.mockResolvedValueOnce({
      data: { currentLevel: "aal1", nextLevel: "aal2" },
      error: null,
    });
    const mfaLogin = await signInWithPasswordAction({
      email: "admin@example.com",
      password: "Password1!",
    });
    expect(mfaLogin).toEqual({ ok: true, data: { requiresMfa: true } });
    // Only the per-email-hash bucket runs when client IP is "unknown".
    expect(enforceRateLimitMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: "auth:login:hash:admin@example.com" }),
      expect.any(String)
    );
  });

  it("signUpWithEmailAction enforces atomic Turnstile/rate-limit, rejects whitespace passwords, and propagates nextPath", async () => {
    const spacesRes = await signUpWithEmailAction({
      fullName: "Meera Nair",
      email: "meera@example.com",
      password: "        ",
    });
    expect(spacesRes.ok).toBe(false);

    signUpMock.mockResolvedValueOnce({
      data: { user: { id: "u-new" }, session: null },
      error: null,
    });
    const res = await signUpWithEmailAction({
      fullName: "Meera Nair",
      email: "meera@example.com",
      password: "strong-password-1",
      nextPath: "/orders/99",
      turnstileToken: "cf-signup",
    });
    expect(res).toEqual({ ok: true, data: { status: "confirmation_required" } });
    expect(signUpMock).toHaveBeenCalledWith({
      email: "meera@example.com",
      password: "strong-password-1",
      options: {
        data: { full_name: "Meera Nair" },
        emailRedirectTo: "http://localhost:3000/auth/callback?next=%2Forders%2F99",
      },
    });
  });

  it("requestPasswordResetAction logs and surfaces provider errors while preserving user_not_found non-enumeration", async () => {
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      resetPasswordForEmailMock.mockResolvedValueOnce({
        error: { status: 500, code: "unexpected_failure", message: "SMTP connection refused" },
      });
      const smtpErr = await requestPasswordResetAction({ email: "diner@example.com" });
      expect(smtpErr.ok).toBe(false);
      if (!smtpErr.ok) {
        expect(smtpErr.error.code).toBe("INTERNAL_ERROR");
      }
      expect(stderrSpy).toHaveBeenCalledTimes(1);

      resetPasswordForEmailMock.mockResolvedValueOnce({
        error: { status: 400, code: "user_not_found", message: "User not found" },
      });
      const unknown = await requestPasswordResetAction({ email: "nobody@example.com" });
      expect(unknown).toEqual({ ok: true, data: { sent: true } });
    } finally {
      stderrSpy.mockRestore();
    }
  });

  it("resendVerificationEmailAction preserves sanitized nextPath in emailRedirectTo", async () => {
    resendMock.mockResolvedValueOnce({ error: null });
    const res = await resendVerificationEmailAction({
      email: "new@example.com",
      nextPath: "/checkout",
    });
    expect(res).toEqual({ ok: true, data: { sent: true } });
    expect(resendMock).toHaveBeenCalledWith({
      type: "signup",
      email: "new@example.com",
      options: { emailRedirectTo: "http://localhost:3000/auth/callback?next=%2Fcheckout" },
    });
  });

  it("forwards captchaToken to all Supabase Auth flows when resolveAuthCaptchaToken returns one and maps captcha_failed", async () => {
    resolveAuthCaptchaTokenMock.mockResolvedValue("cf-passthrough-token");

    signInWithPasswordMock.mockResolvedValueOnce({
      data: { user: { id: "u-1" } },
      error: null,
    });
    await signInWithPasswordAction({
      email: "diner@example.com",
      password: "Password1!",
      turnstileToken: "cf-passthrough-token",
    });
    expect(signInWithPasswordMock).toHaveBeenCalledWith({
      email: "diner@example.com",
      password: "Password1!",
      options: { captchaToken: "cf-passthrough-token" },
    });

    signUpMock.mockResolvedValueOnce({
      data: { user: { id: "u-2" }, session: null },
      error: null,
    });
    await signUpWithEmailAction({
      fullName: "Meera Nair",
      email: "meera@example.com",
      password: "strong-password-1",
      nextPath: "/orders",
      turnstileToken: "cf-passthrough-token",
    });
    expect(signUpMock).toHaveBeenCalledWith({
      email: "meera@example.com",
      password: "strong-password-1",
      options: {
        data: { full_name: "Meera Nair" },
        emailRedirectTo: "http://localhost:3000/auth/callback?next=%2Forders",
        captchaToken: "cf-passthrough-token",
      },
    });

    resetPasswordForEmailMock.mockResolvedValueOnce({ error: null });
    await requestPasswordResetAction({
      email: "diner@example.com",
      turnstileToken: "cf-passthrough-token",
    });
    expect(resetPasswordForEmailMock).toHaveBeenCalledWith("diner@example.com", {
      redirectTo: "http://localhost:3000/auth/callback?next=%2Fauth%2Freset-password",
      captchaToken: "cf-passthrough-token",
    });

    resendMock.mockResolvedValueOnce({ error: null });
    await resendVerificationEmailAction({
      email: "diner@example.com",
      turnstileToken: "cf-passthrough-token",
    });
    expect(resendMock).toHaveBeenCalledWith({
      type: "signup",
      email: "diner@example.com",
      options: {
        emailRedirectTo: "http://localhost:3000/auth/callback",
        captchaToken: "cf-passthrough-token",
      },
    });

    signInWithPasswordMock.mockResolvedValueOnce({
      data: { user: null },
      error: {
        status: 400,
        code: "captcha_failed",
        message: "captcha verification process failed",
      },
    });
    const captchaErr = await signInWithPasswordAction({
      email: "diner@example.com",
      password: "Password1!",
      turnstileToken: "cf-passthrough-token",
    });
    expect(captchaErr.ok).toBe(false);
    if (!captchaErr.ok) {
      expect(captchaErr.error.code).toBe("VALIDATION_ERROR");
      expect(captchaErr.error.message).toMatch(/security check/i);
    }
  });

  it("maps Supabase HIBP leaked/pwned password rejections to clear user-facing copy", async () => {
    signUpMock.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: {
        status: 422,
        code: "weak_password",
        reasons: ["pwned"],
        message: "Password is known to be weak and easy to guess, please choose a different one.",
      },
    });
    const signupLeaked = await signUpWithEmailAction({
      fullName: "Meera Nair",
      email: "meera@example.com",
      password: "password1234",
    });
    expect(signupLeaked.ok).toBe(false);
    if (!signupLeaked.ok) {
      expect(signupLeaked.error.code).toBe("VALIDATION_ERROR");
      expect(signupLeaked.error.message).toMatch(/data breach|easy to guess/i);
    }

    getUserMock.mockResolvedValueOnce({ data: { user: { id: "u-1" } }, error: null });
    updateUserMock.mockResolvedValueOnce({
      error: {
        status: 422,
        code: "weak_password",
        reasons: ["pwned"],
        message: "Password is known to be weak and easy to guess.",
      },
    });
    const updateLeaked = await updatePasswordAction({ password: "password1234" });
    expect(updateLeaked.ok).toBe(false);
    if (!updateLeaked.ok) {
      expect(updateLeaked.error.code).toBe("VALIDATION_ERROR");
      expect(updateLeaked.error.message).toMatch(/data breach|easy to guess/i);
    }
  });

  it("blocks HIBP-breached passwords before calling Supabase signUp or updateUser", async () => {
    const { AppError } = await import("@/lib/errors/app-error");
    assertPasswordNotBreachedMock.mockRejectedValueOnce(
      new AppError(
        "VALIDATION_ERROR",
        "This password has appeared in a known data breach or is too easy to guess. Choose a stronger, unique password."
      )
    );

    const signUpBlocked = await signUpWithEmailAction({
      fullName: "Meera Nair",
      email: "meera@example.com",
      password: "password1234",
    });
    expect(signUpBlocked.ok).toBe(false);
    if (!signUpBlocked.ok) {
      expect(signUpBlocked.error.code).toBe("VALIDATION_ERROR");
      expect(signUpBlocked.error.message).toMatch(/data breach/i);
    }
    expect(signUpMock).not.toHaveBeenCalled();

    getUserMock.mockResolvedValueOnce({ data: { user: { id: "u-1" } }, error: null });
    assertPasswordNotBreachedMock.mockRejectedValueOnce(
      new AppError(
        "VALIDATION_ERROR",
        "This password has appeared in a known data breach or is too easy to guess. Choose a stronger, unique password."
      )
    );
    const updateBlocked = await updatePasswordAction({ password: "password1234" });
    expect(updateBlocked.ok).toBe(false);
    if (!updateBlocked.ok) {
      expect(updateBlocked.error.code).toBe("VALIDATION_ERROR");
    }
    expect(updateUserMock).not.toHaveBeenCalled();
  });
});
