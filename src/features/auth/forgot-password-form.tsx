// src/features/auth/forgot-password-form.tsx
// Mobile-first password reset request card with Turnstile protection and non-enumerating confirmation.
"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Input,
  TurnstileWidget,
  toast,
} from "@/components/ui";
import { routes } from "@/config/routes";
import { AuthCardFrame, AuthFormErrorAlert } from "@/features/auth/auth-card-header";
import { forgotPasswordSchema } from "@/features/auth/auth-schemas";
import { requestPasswordResetAction } from "@/server/actions/auth.actions";

/** Renders the forgot-password form triggering Supabase PKCE password recovery emails. */
export function ForgotPasswordForm() {
  const emailRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [sentToEmail, setSentToEmail] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resendCooldownSeconds, setResendCooldownSeconds] = useState(0);

  useEffect(() => {
    if (resendCooldownSeconds <= 0) return;
    const timer = setTimeout(() => setResendCooldownSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldownSeconds]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    setFormError(null);

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setEmailError(parsed.error.issues[0]?.message);
      emailRef.current?.focus();
      return;
    }

    setEmailError(undefined);
    setIsSubmitting(true);
    try {
      const res = await requestPasswordResetAction({
        email: parsed.data.email,
        ...(turnstileToken ? { turnstileToken } : {}),
      });
      if (!res.ok) {
        setFormError(res.error.message);
        setTurnstileResetKey((k) => k + 1);
        setTurnstileToken("");
        return;
      }
      setSentToEmail(parsed.data.email);
      setResendCooldownSeconds(60);
      toast.success("If an account exists, a password reset link has been sent.");
    } catch {
      setFormError("Unable to send reset link right now. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (sentToEmail) {
    return (
      <AuthCardFrame backFallbackHref={routes.auth.login}>
        <Card className="overflow-hidden shadow-md">
          <CardHeader>
            <CardTitle className="text-xl sm:text-2xl">Check your email</CardTitle>
            <CardDescription>
              If an account exists for{" "}
              <span className="text-text-primary font-medium">{sentToEmail}</span>, we sent a
              password reset link.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-text-secondary space-y-4 text-sm">
            <p>Open the link in your inbox (or spam folder) to choose a new password.</p>
            <div className="space-y-2.5">
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="w-full"
                disabled={resendCooldownSeconds > 0}
                onClick={() => {
                  setSentToEmail(null);
                  setTurnstileToken("");
                  setTurnstileResetKey((k) => k + 1);
                }}
              >
                {resendCooldownSeconds > 0
                  ? `Try again in ${String(resendCooldownSeconds)}s`
                  : "Send reset link again"}
              </Button>
              <Button asChild size="lg" className="w-full">
                <Link href={routes.auth.login}>Return to sign in</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </AuthCardFrame>
    );
  }

  return (
    <AuthCardFrame backFallbackHref={routes.auth.login}>
      <Card className="overflow-hidden shadow-md">
        <CardHeader>
          <CardTitle className="text-xl sm:text-2xl">Reset password</CardTitle>
          <CardDescription>
            Enter your account email and we will send you a secure link to set a new password.
          </CardDescription>
        </CardHeader>

        <form noValidate onSubmit={handleSubmit}>
          <CardContent className="space-y-4">
            <AuthFormErrorAlert message={formError} />

            <div className="space-y-1.5">
              <label htmlFor="reset-email" className="text-text-primary block text-sm font-medium">
                Email address
              </label>
              <Input
                ref={emailRef}
                id="reset-email"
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
                  if (emailError) setEmailError(undefined);
                }}
                error={Boolean(emailError)}
                aria-describedby={emailError ? "reset-email-error" : undefined}
                placeholder="you@example.com"
              />
              {emailError ? (
                <p id="reset-email-error" role="alert" className="text-error text-xs font-medium">
                  {emailError}
                </p>
              ) : null}
            </div>

            <TurnstileWidget
              action="password_reset"
              resetKey={turnstileResetKey}
              onToken={setTurnstileToken}
              onExpire={() => setTurnstileToken("")}
              onError={() => setFormError("Security check could not load. Refresh and retry.")}
            />

            <Button type="submit" size="lg" isLoading={isSubmitting} className="w-full">
              {isSubmitting ? "Sending link..." : "Send reset link"}
            </Button>
          </CardContent>
        </form>

        <CardFooter className="border-border-subtle bg-surface flex-col items-start gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-text-secondary text-sm">Remembered your password?</p>
          <Button asChild variant="outline" size="md" className="w-full sm:w-auto">
            <Link href={routes.auth.login}>Back to sign in</Link>
          </Button>
        </CardFooter>
      </Card>
    </AuthCardFrame>
  );
}
