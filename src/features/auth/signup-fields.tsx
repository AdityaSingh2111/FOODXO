// src/features/auth/signup-fields.tsx
// Presentational field controls and confirmation card with verification resend extracted from SignupForm.
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  TurnstileWidget,
  toast,
} from "@/components/ui";
import { AuthCardFrame, AuthFormErrorAlert } from "@/features/auth/auth-card-header";
import { PasswordInput } from "@/features/auth/password-input";
import { resendVerificationEmailAction } from "@/server/actions/auth.actions";

import type { RefObject } from "react";

export type SignupFieldName = "fullName" | "email" | "password";
export type SignupFieldErrors = Partial<Record<SignupFieldName, string | undefined>>;

export function SignupFieldError({ id, message }: { id: string; message?: string | undefined }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-error text-xs font-medium">
      {message}
    </p>
  );
}

function readRetryAfterSeconds(details: Record<string, unknown> | undefined): number | null {
  const raw = details?.retryAfterSeconds;
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
    return null;
  }
  return Math.min(3600, Math.ceil(raw));
}

/** Confirmation view shown after email verification signup succeeds without immediate session. */
export function SignupConfirmationView({
  confirmationEmail,
  loginHref,
  nextPath,
  initialCooldownSeconds = 60,
}: {
  readonly confirmationEmail: string;
  readonly loginHref: string;
  readonly nextPath?: string | undefined;
  readonly initialCooldownSeconds?: number | undefined;
}) {
  const [isResending, setIsResending] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(() =>
    Math.max(0, Math.floor(initialCooldownSeconds))
  );
  const [resendError, setResendError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setTimeout(() => setCooldownSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldownSeconds]);

  async function handleResend() {
    if (isResending || cooldownSeconds > 0) return;
    setResendError(null);
    setIsResending(true);
    try {
      const res = await resendVerificationEmailAction({
        email: confirmationEmail,
        ...(nextPath ? { nextPath } : {}),
        ...(turnstileToken ? { turnstileToken } : {}),
      });
      if (!res.ok) {
        const retrySeconds = readRetryAfterSeconds(res.error.details);
        if (retrySeconds !== null) {
          setCooldownSeconds(retrySeconds);
        }
        setResendError(res.error.message);
        return;
      }
      setCooldownSeconds(60);
      toast.success("Verification email resent. Check your inbox.");
    } catch {
      setResendError("Unable to resend verification email right now. Please try again.");
    } finally {
      setTurnstileResetKey((k) => k + 1);
      setTurnstileToken("");
      setIsResending(false);
    }
  }

  return (
    <AuthCardFrame>
      <Card className="overflow-hidden shadow-md">
        <CardHeader>
          <CardTitle className="text-xl sm:text-2xl">Check your email</CardTitle>
          <CardDescription>
            We sent a verification link to{" "}
            <span className="text-text-primary font-medium">{confirmationEmail}</span>.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-text-secondary space-y-4 text-sm">
          <AuthFormErrorAlert message={resendError} />
          <p>
            Open the verification link in your inbox (or spam folder) to activate your account. If
            an account already exists for this email, sign in or reset your password instead.
          </p>
          <TurnstileWidget
            action="resend"
            resetKey={turnstileResetKey}
            onToken={setTurnstileToken}
            onExpire={() => setTurnstileToken("")}
            onError={() => setResendError("Security check could not load. Refresh and retry.")}
          />
          <div className="space-y-2.5">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="w-full"
              isLoading={isResending}
              disabled={cooldownSeconds > 0}
              onClick={handleResend}
            >
              {cooldownSeconds > 0
                ? `Resend available in ${String(cooldownSeconds)}s`
                : "Resend verification email"}
            </Button>
            <Button asChild size="lg" className="w-full">
              <Link href={loginHref}>Return to sign in</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </AuthCardFrame>
  );
}

export interface SignupFormInputsProps {
  readonly fullName: string;
  readonly email: string;
  readonly password: string;
  readonly fieldErrors: SignupFieldErrors;
  readonly fullNameRef: RefObject<HTMLInputElement | null>;
  readonly emailRef: RefObject<HTMLInputElement | null>;
  readonly passwordRef: RefObject<HTMLInputElement | null>;
  readonly onChangeField: (field: SignupFieldName, value: string) => void;
  readonly onBlurField: (field: SignupFieldName, value: string) => void;
}

/** Controlled inputs for full name, email address, and password on the signup card. */
export function SignupFormInputs({
  fullName,
  email,
  password,
  fieldErrors,
  fullNameRef,
  emailRef,
  passwordRef,
  onChangeField,
  onBlurField,
}: SignupFormInputsProps) {
  return (
    <>
      <div className="space-y-1.5">
        <label htmlFor="signup-name" className="text-text-primary block text-sm font-medium">
          Full name
        </label>
        <Input
          ref={fullNameRef}
          id="signup-name"
          name="fullName"
          type="text"
          autoComplete="name"
          autoCapitalize="words"
          value={fullName}
          onChange={(event) => onChangeField("fullName", event.target.value)}
          onBlur={() => onBlurField("fullName", fullName)}
          error={Boolean(fieldErrors.fullName)}
          aria-describedby={fieldErrors.fullName ? "signup-name-error" : undefined}
          placeholder="Asha Kulkarni"
        />
        <SignupFieldError id="signup-name-error" message={fieldErrors.fullName} />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="signup-email" className="text-text-primary block text-sm font-medium">
          Email address
        </label>
        <Input
          ref={emailRef}
          id="signup-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={email}
          onChange={(event) => onChangeField("email", event.target.value)}
          onBlur={() => onBlurField("email", email)}
          error={Boolean(fieldErrors.email)}
          aria-describedby={fieldErrors.email ? "signup-email-error" : undefined}
          placeholder="you@example.com"
        />
        <SignupFieldError id="signup-email-error" message={fieldErrors.email} />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="signup-password" className="text-text-primary block text-sm font-medium">
          Password
        </label>
        <PasswordInput
          ref={passwordRef}
          id="signup-password"
          name="password"
          autoComplete="new-password"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={password}
          onChange={(event) => onChangeField("password", event.target.value)}
          onBlur={() => onBlurField("password", password)}
          error={Boolean(fieldErrors.password)}
          aria-describedby={fieldErrors.password ? "signup-password-error" : "signup-password-hint"}
          placeholder="At least 8 characters"
        />
        {fieldErrors.password ? (
          <SignupFieldError id="signup-password-error" message={fieldErrors.password} />
        ) : (
          <p id="signup-password-hint" className="text-text-tertiary text-xs">
            Minimum 8 characters.
          </p>
        )}
      </div>
    </>
  );
}
