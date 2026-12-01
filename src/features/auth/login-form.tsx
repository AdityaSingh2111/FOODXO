// src/features/auth/login-form.tsx
// Mobile-first email/password + Google OAuth sign-in card with show/hide password and AAL2 step-up.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, Card, CardContent, CardFooter, Input, toast } from "@/components/ui";
import { routes } from "@/config/routes";
import {
  AuthCardFrame,
  AuthCardHeader,
  AuthFormErrorAlert,
} from "@/features/auth/auth-card-header";
import { extractAuthFieldErrors, loginFormSchema } from "@/features/auth/auth-schemas";
import { PasswordInput } from "@/features/auth/password-input";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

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
 * Renders the customer/chef/admin sign-in card with Google OAuth, password visibility toggle,
 * safe same-origin redirects, and AAL2 MFA challenge routing.
 */
export function LoginForm({ nextPath, callbackError, preferBackFallback }: LoginFormProps) {
  const router = useRouter();
  const safeNext = sanitizeRedirectPath(nextPath, routes.public.home);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(() =>
    callbackError ? "Your sign-in link expired or failed. Please try again." : null
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = loginFormSchema.safeParse({ email, password });
    if (!parsed.success) {
      setFieldErrors(extractAuthFieldErrors(parsed.error, ["email", "password"]));
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const supabase = createBrowserSupabaseClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });

      if (signInError) {
        const message = signInError.message || "Invalid email or password.";
        setFormError(message);
        toast.error(message);
        return;
      }

      const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aalData?.nextLevel === "aal2" && aalData.currentLevel !== "aal2") {
        toast.info("Enter your authenticator code to finish signing in.");
        router.push(`${routes.auth.mfaChallenge}?next=${encodeURIComponent(safeNext)}`);
        router.refresh();
        return;
      }

      toast.success("Signed in successfully.");
      router.push(safeNext);
    } catch {
      const fallbackMessage = "Unable to complete sign-in right now. Please try again.";
      setFormError(fallbackMessage);
      toast.error(fallbackMessage);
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
        <AuthCardHeader
          title="Welcome back"
          description="Sign in to track orders, saved addresses, or your kitchen."
          nextPath={safeNext}
          onOAuthError={setFormError}
        />

        <form noValidate onSubmit={handleSubmit}>
          <CardContent className="space-y-4 pt-4">
            <AuthFormErrorAlert message={formError} />

            <div className="space-y-1.5">
              <label htmlFor="login-email" className="text-text-primary block text-sm font-medium">
                Email address
              </label>
              <Input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }}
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
              <label
                htmlFor="login-password"
                className="text-text-primary block text-sm font-medium"
              >
                Password
              </label>
              <PasswordInput
                id="login-password"
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (fieldErrors.password) {
                    setFieldErrors((prev) => ({ ...prev, password: undefined }));
                  }
                }}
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
