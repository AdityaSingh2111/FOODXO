// src/features/auth/login-form.tsx
// Minimal email/password + Google OAuth sign-in card with focus management, mapped errors, and AAL2 step-up.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import {
  Button,
  Card,
  CardContent,
  CardFooter,
  Input,
  TurnstileWidget,
  toast,
} from "@/components/ui";
import { routes } from "@/config/routes";
import {
  AuthCardFrame,
  AuthCardHeader,
  AuthFormErrorAlert,
} from "@/features/auth/auth-card-header";
import { mapAuthCallbackErrorMessage, mapAuthErrorMessage } from "@/features/auth/auth-errors";
import { extractAuthFieldErrors, loginFormSchema } from "@/features/auth/auth-schemas";
import { PasswordInput } from "@/features/auth/password-input";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import {
  resendVerificationEmailAction,
  signInWithPasswordAction,
} from "@/server/actions/auth.actions";

export interface LoginFormProps {
  /** Candidate relative destination URL supplied via query parameters. */
  nextPath?: string | undefined;
  /** Optional auth callback error key for surfacing user-friendly feedback. */
  callbackError?: string | undefined;
  /** Forces the header Back button to navigate to `/` instead of stepping back into a signed-out route. */
  preferBackFallback?: boolean | undefined;
}

type LoginFieldErrors = Partial<Record<"email" | "password", string | undefined>>;

/**
 * Renders the ultra-minimal customer/chef/admin sign-in card with Google OAuth, password
 * visibility toggle, safe same-origin redirects, and AAL2 MFA challenge routing.
 */
export function LoginForm({ nextPath, callbackError, preferBackFallback }: LoginFormProps) {
  const router = useRouter();
  const safeNext = sanitizeRedirectPath(nextPath, routes.public.home);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(() =>
    mapAuthCallbackErrorMessage(callbackError)
  );
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [isResendingConfirmation, setIsResendingConfirmation] = useState(false);
  const [resendCooldownSeconds, setResendCooldownSeconds] = useState(0);
  const [resendTurnstileToken, setResendTurnstileToken] = useState("");
  const [resendTurnstileResetKey, setResendTurnstileResetKey] = useState(0);

  useEffect(() => {
    if (resendCooldownSeconds <= 0) return;
    const timer = setTimeout(() => setResendCooldownSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldownSeconds]);

  useEffect(() => {
    // Invalidate Next.js Client Router Cache when redirected here so pressing Back re-renders fresh auth chrome.
    if (safeNext !== routes.public.home || Boolean(callbackError)) {
      router.refresh?.();
    }
  }, [safeNext, callbackError, router]);

  function validateFieldOnBlur(field: "email" | "password", value: string) {
    if (!value && !fieldErrors[field]) return;
    const check = loginFormSchema.shape[field].safeParse(value);
    setFieldErrors((p) => ({
      ...p,
      [field]: check.success ? undefined : check.error.issues[0]?.message,
    }));
  }

  async function handleResendUnconfirmed() {
    if (!unconfirmedEmail || isResendingConfirmation || resendCooldownSeconds > 0) return;
    setIsResendingConfirmation(true);
    try {
      const res = await resendVerificationEmailAction({
        email: unconfirmedEmail,
        nextPath: safeNext,
        ...(resendTurnstileToken ? { turnstileToken: resendTurnstileToken } : {}),
      });
      if (!res.ok) {
        const rawRetry = res.error.details?.retryAfterSeconds;
        if (typeof rawRetry === "number" && Number.isFinite(rawRetry) && rawRetry > 0) {
          setResendCooldownSeconds(Math.min(3600, Math.ceil(rawRetry)));
        }
        setFormError(res.error.message);
        return;
      }
      setResendCooldownSeconds(60);
      toast.success("Verification email resent. Check your inbox.");
    } catch {
      setFormError("Unable to resend verification email right now. Please try again.");
    } finally {
      setResendTurnstileResetKey((k) => k + 1);
      setResendTurnstileToken("");
      setIsResendingConfirmation(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    setFormError(null);
    setUnconfirmedEmail(null);

    const parsed = loginFormSchema.safeParse({ email, password });
    if (!parsed.success) {
      const nextErrors = extractAuthFieldErrors(parsed.error, ["email", "password"]);
      setFieldErrors(nextErrors);
      if (nextErrors.email) emailRef.current?.focus();
      else if (nextErrors.password) passwordRef.current?.focus();
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const res = await signInWithPasswordAction({
        email: parsed.data.email,
        password: parsed.data.password,
        ...(turnstileToken ? { turnstileToken } : {}),
      });

      if (!res.ok) {
        setFormError(res.error.message);
        if (res.error.details?.reason === "email_not_confirmed") {
          setUnconfirmedEmail(parsed.data.email);
        }
        setTurnstileResetKey((k) => k + 1);
        setTurnstileToken("");
        return;
      }

      if (res.data.requiresMfa) {
        toast.info("Enter your authenticator code to finish signing in.");
        router.push(`${routes.auth.mfaChallenge}?next=${encodeURIComponent(safeNext)}`);
        router.refresh();
        return;
      }

      toast.success("Signed in successfully.");
      router.push(safeNext);
      router.refresh();
    } catch (caughtError: unknown) {
      setFormError(mapAuthErrorMessage(caughtError, "login"));
    } finally {
      setIsSubmitting(false);
    }
  }

  const signupHref =
    safeNext !== routes.public.home
      ? `${routes.auth.signup}?next=${encodeURIComponent(safeNext)}`
      : routes.auth.signup;

  return (
    <AuthCardFrame preferBackFallback={preferBackFallback}>
      <Card className="overflow-hidden shadow-md">
        <AuthCardHeader title="Sign in" nextPath={safeNext} onOAuthError={setFormError} />

        <form noValidate onSubmit={handleSubmit}>
          <CardContent className="space-y-4 pt-4">
            <AuthFormErrorAlert message={formError} />

            {unconfirmedEmail ? (
              <div className="space-y-2.5">
                <TurnstileWidget
                  action="resend"
                  resetKey={resendTurnstileResetKey}
                  onToken={setResendTurnstileToken}
                  onExpire={() => setResendTurnstileToken("")}
                  onError={() => setFormError("Security check could not load. Refresh and retry.")}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  className="w-full"
                  isLoading={isResendingConfirmation}
                  disabled={resendCooldownSeconds > 0}
                  onClick={handleResendUnconfirmed}
                >
                  {resendCooldownSeconds > 0
                    ? `Resend available in ${String(resendCooldownSeconds)}s`
                    : "Resend verification email"}
                </Button>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label htmlFor="login-email" className="text-text-primary block text-sm font-medium">
                Email address
              </label>
              <Input
                ref={emailRef}
                id="login-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (formError) setFormError(null);
                  if (unconfirmedEmail) setUnconfirmedEmail(null);
                  if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }}
                onBlur={() => validateFieldOnBlur("email", email)}
                error={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
                placeholder="you@example.com"
              />
              {fieldErrors.email ? (
                <p id="login-email-error" role="alert" className="text-error text-xs font-medium">
                  {fieldErrors.email}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="login-password"
                  className="text-text-primary block text-sm font-medium"
                >
                  Password
                </label>
                <Link
                  href={routes.auth.forgotPassword}
                  className="text-primary hover:text-primary-hover text-xs font-medium underline-offset-4 hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <PasswordInput
                ref={passwordRef}
                id="login-password"
                name="password"
                autoComplete="current-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (formError) setFormError(null);
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                }}
                onBlur={() => validateFieldOnBlur("password", password)}
                error={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? "login-password-error" : undefined}
                placeholder="Enter your password"
              />
              {fieldErrors.password ? (
                <p
                  id="login-password-error"
                  role="alert"
                  className="text-error text-xs font-medium"
                >
                  {fieldErrors.password}
                </p>
              ) : null}
            </div>

            <TurnstileWidget
              action="login"
              resetKey={turnstileResetKey}
              onToken={setTurnstileToken}
              onExpire={() => setTurnstileToken("")}
              onError={() => setFormError("Security check could not load. Refresh and retry.")}
            />

            <Button type="submit" size="lg" isLoading={isSubmitting} className="w-full">
              {isSubmitting ? "Signing in..." : "Sign in"}
            </Button>
          </CardContent>
        </form>

        <CardFooter className="border-border-subtle bg-surface flex-col items-start gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-text-secondary text-sm">New here?</p>
          <Button asChild variant="outline" size="md" className="w-full sm:w-auto">
            <Link href={signupHref}>Create account</Link>
          </Button>
        </CardFooter>
      </Card>
    </AuthCardFrame>
  );
}
