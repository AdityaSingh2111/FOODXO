// src/features/auth/login-form.tsx
// Accessible mobile-first email + password sign-in form with AAL2 MFA challenge routing.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { OfflineGuardBanner } from "@/components/patterns";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Input,
  toast,
} from "@/components/ui";
import { routes } from "@/config/routes";
import { loginFormSchema } from "@/features/auth/auth-schemas";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

export interface LoginFormProps {
  /** Candidate relative destination URL supplied via query parameters. */
  nextPath?: string | undefined;
  /** Optional auth callback error key for surfacing user-friendly feedback. */
  callbackError?: string | undefined;
}

interface LoginFieldErrors {
  email?: string | undefined;
  password?: string | undefined;
}

/**
 * Renders the customer/chef/admin sign-in card backed by Supabase Auth, enforcing safe
 * same-origin redirects and redirecting AAL1 MFA-enrolled accounts to `/auth/mfa`.
 */
export function LoginForm({ nextPath, callbackError }: LoginFormProps) {
  const router = useRouter();
  const safeNext = sanitizeRedirectPath(nextPath, routes.public.home);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(() =>
    callbackError ? "Your sign-in link expired or could not be verified. Please try again." : null
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = loginFormSchema.safeParse({ email, password });
    if (!parsed.success) {
      const nextErrors: LoginFieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "email" && !nextErrors.email) {
          nextErrors.email = issue.message;
        } else if (key === "password" && !nextErrors.password) {
          nextErrors.password = issue.message;
        }
      }
      setFieldErrors(nextErrors);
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
      router.refresh();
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
    <div className="space-y-4">
      <OfflineGuardBanner />

      <Card>
        <CardHeader>
          <CardTitle className="text-xl sm:text-2xl">Sign in</CardTitle>
          <CardDescription>
            Access your neighbourhood kitchen orders, saved addresses, or chef workspace.
          </CardDescription>
        </CardHeader>

        <form noValidate onSubmit={handleSubmit}>
          <CardContent className="space-y-4">
            {formError ? (
              <div
                role="alert"
                className="border-error/30 bg-error-bg text-error rounded-[var(--radius-md)] border px-3 py-2.5 text-sm font-medium"
              >
                {formError}
              </div>
            ) : null}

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
                  if (fieldErrors.email) {
                    setFieldErrors((prev) => ({ ...prev, email: undefined }));
                  }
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
              <Input
                id="login-password"
                name="password"
                type="password"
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
          <p className="text-text-secondary text-sm">New to the marketplace?</p>
          <Button asChild variant="outline" size="md" className="w-full sm:w-auto">
            <Link href={signupHref}>Create account</Link>
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
