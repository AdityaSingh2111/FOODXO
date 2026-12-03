// src/features/auth/signup-form.tsx
// Minimal registration + Google OAuth card with focus management, mapped errors, and PKCE email callback.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { Button, Card, CardContent, CardFooter, TurnstileWidget, toast } from "@/components/ui";
import { routes } from "@/config/routes";
import {
  AuthCardFrame,
  AuthCardHeader,
  AuthFormErrorAlert,
} from "@/features/auth/auth-card-header";
import { mapAuthErrorMessage } from "@/features/auth/auth-errors";
import { extractAuthFieldErrors, signupFormSchema } from "@/features/auth/auth-schemas";
import { SignupConfirmationView, SignupFormInputs } from "@/features/auth/signup-fields";
import { PolicyConsentLinks } from "@/features/policies/policy-consent-links";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { verifyAuthAttemptAction } from "@/server/actions/auth.actions";

import type { SignupFieldErrors, SignupFieldName } from "@/features/auth/signup-fields";

export interface SignupFormProps {
  /** Candidate relative destination URL propagated through PKCE / OAuth callbacks. */
  nextPath?: string | undefined;
}

/**
 * Collects full name, email, and password—or initiates Google OAuth—to create a customer account
 * while preserving sanitized `?next=` redirects.
 */
export function SignupForm({ nextPath }: SignupFormProps) {
  const router = useRouter();
  const safeNext = sanitizeRedirectPath(nextPath, routes.public.home);
  const fullNameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<SignupFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loginHref =
    safeNext !== routes.public.home
      ? `${routes.auth.login}?next=${encodeURIComponent(safeNext)}`
      : routes.auth.login;

  function validateFieldOnBlur(field: SignupFieldName, value: string) {
    if (!value && !fieldErrors[field]) {
      return;
    }
    const check = signupFormSchema.shape[field].safeParse(value);
    setFieldErrors((prev) => ({
      ...prev,
      [field]: check.success ? undefined : check.error.issues[0]?.message,
    }));
  }

  function handleFieldChange(field: SignupFieldName, value: string) {
    if (field === "fullName") setFullName(value);
    if (field === "email") setEmail(value);
    if (field === "password") setPassword(value);
    if (formError) setFormError(null);
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    setFormError(null);

    const parsed = signupFormSchema.safeParse({ fullName, email, password });
    if (!parsed.success) {
      const nextErrors = extractAuthFieldErrors(parsed.error, ["fullName", "email", "password"]);
      setFieldErrors(nextErrors);
      if (nextErrors.fullName) fullNameRef.current?.focus();
      else if (nextErrors.email) emailRef.current?.focus();
      else if (nextErrors.password) passwordRef.current?.focus();
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const guard = await verifyAuthAttemptAction({
        flow: "signup",
        email: parsed.data.email,
        ...(turnstileToken ? { turnstileToken } : {}),
      });
      if (!guard.ok) {
        setFormError(guard.error.message);
        setTurnstileResetKey((k) => k + 1);
        setTurnstileToken("");
        return;
      }

      const supabase = createBrowserSupabaseClient();
      const callbackPath = `${routes.auth.callback}?next=${encodeURIComponent(safeNext)}`;
      const emailRedirectTo =
        typeof window !== "undefined" ? `${window.location.origin}${callbackPath}` : callbackPath;

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
        options: { data: { full_name: parsed.data.fullName }, emailRedirectTo },
      });

      if (signUpError) {
        setFormError(mapAuthErrorMessage(signUpError, "signup"));
        setTurnstileResetKey((k) => k + 1);
        setTurnstileToken("");
        return;
      }

      if (data.session) {
        toast.success("Account created successfully.");
        router.push(safeNext);
        router.refresh();
        return;
      }

      setConfirmationEmail(parsed.data.email);
      toast.success("Check your email to confirm your account.");
    } catch (caughtError: unknown) {
      setFormError(mapAuthErrorMessage(caughtError, "signup"));
    } finally {
      setIsSubmitting(false);
    }
  }

  if (confirmationEmail) {
    return <SignupConfirmationView confirmationEmail={confirmationEmail} loginHref={loginHref} />;
  }

  return (
    <AuthCardFrame>
      <Card className="overflow-hidden shadow-md">
        <AuthCardHeader title="Create account" nextPath={safeNext} onOAuthError={setFormError} />

        <form noValidate onSubmit={handleSubmit}>
          <CardContent className="space-y-4 pt-4">
            <AuthFormErrorAlert message={formError} />

            <SignupFormInputs
              fullName={fullName}
              email={email}
              password={password}
              fieldErrors={fieldErrors}
              fullNameRef={fullNameRef}
              emailRef={emailRef}
              passwordRef={passwordRef}
              onChangeField={handleFieldChange}
              onBlurField={validateFieldOnBlur}
            />

            <TurnstileWidget
              action="signup"
              resetKey={turnstileResetKey}
              onToken={setTurnstileToken}
              onExpire={() => setTurnstileToken("")}
              onError={() => setFormError("Security check could not load. Refresh and retry.")}
            />

            <Button type="submit" size="lg" isLoading={isSubmitting} className="w-full">
              {isSubmitting ? "Creating account..." : "Create account"}
            </Button>

            <PolicyConsentLinks prefixText="By creating an account, you agree to our" />
          </CardContent>
        </form>

        <CardFooter className="border-border-subtle bg-surface flex-col items-start gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-text-secondary text-sm">Already have an account?</p>
          <Button asChild variant="outline" size="md" className="w-full sm:w-auto">
            <Link href={loginHref}>Sign in</Link>
          </Button>
        </CardFooter>
      </Card>
    </AuthCardFrame>
  );
}
