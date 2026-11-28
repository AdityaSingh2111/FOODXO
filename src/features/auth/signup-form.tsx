// src/features/auth/signup-form.tsx
// Accessible registration form creating a customer account with PKCE email callback support.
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
import { signupFormSchema } from "@/features/auth/auth-schemas";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

export interface SignupFormProps {
  /** Candidate relative destination URL propagated through the PKCE email callback. */
  nextPath?: string | undefined;
}

interface SignupFieldErrors {
  fullName?: string | undefined;
  email?: string | undefined;
  password?: string | undefined;
}

/**
 * Collects full name, email, and password to register a new account via Supabase Auth,
 * directing confirmation links back to `/auth/callback` with sanitized `next`.
 */
export function SignupForm({ nextPath }: SignupFormProps) {
  const router = useRouter();
  const safeNext = sanitizeRedirectPath(nextPath, routes.public.home);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<SignupFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loginHref =
    safeNext !== routes.public.home
      ? `${routes.auth.login}?next=${encodeURIComponent(safeNext)}`
      : routes.auth.login;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = signupFormSchema.safeParse({ fullName, email, password });
    if (!parsed.success) {
      const nextErrors: SignupFieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "fullName" && !nextErrors.fullName) {
          nextErrors.fullName = issue.message;
        } else if (key === "email" && !nextErrors.email) {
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
      const callbackPath = `${routes.auth.callback}?next=${encodeURIComponent(safeNext)}`;
      const emailRedirectTo =
        typeof window !== "undefined" ? `${window.location.origin}${callbackPath}` : callbackPath;

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
        options: {
          data: {
            full_name: parsed.data.fullName,
          },
          emailRedirectTo,
        },
      });

      if (signUpError) {
        const message = signUpError.message || "Unable to create your account.";
        setFormError(message);
        toast.error(message);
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
    } catch {
      const fallbackMessage = "Unable to complete signup right now. Please try again.";
      setFormError(fallbackMessage);
      toast.error(fallbackMessage);
    } finally {
      setIsSubmitting(false);
    }
  }

  if (confirmationEmail) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-xl sm:text-2xl">Check your email</CardTitle>
          <CardDescription>
            We sent a verification link to{" "}
            <span className="text-text-primary font-medium">{confirmationEmail}</span>.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-text-secondary space-y-4 text-sm">
          <p>
            Open the link from that message to verify your account and return directly to the
            marketplace.
          </p>
          <Button asChild size="lg" className="w-full">
            <Link href={loginHref}>Return to sign in</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <OfflineGuardBanner />

      <Card>
        <CardHeader>
          <CardTitle className="text-xl sm:text-2xl">Create account</CardTitle>
          <CardDescription>
            Join to order fresh home-cooked meals from kitchens in your neighbourhood.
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
              <label htmlFor="signup-name" className="text-text-primary block text-sm font-medium">
                Full name
              </label>
              <Input
                id="signup-name"
                name="fullName"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(event) => {
                  setFullName(event.target.value);
                  if (fieldErrors.fullName) {
                    setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                  }
                }}
                error={Boolean(fieldErrors.fullName)}
                aria-describedby={fieldErrors.fullName ? "signup-name-error" : undefined}
                placeholder="Asha Kulkarni"
              />
              {fieldErrors.fullName ? (
                <p id="signup-name-error" role="alert" className="text-error text-xs font-medium">
                  {fieldErrors.fullName}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="signup-email" className="text-text-primary block text-sm font-medium">
                Email address
              </label>
              <Input
                id="signup-email"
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
                aria-describedby={fieldErrors.email ? "signup-email-error" : undefined}
                placeholder="you@example.com"
              />
              {fieldErrors.email ? (
                <p id="signup-email-error" role="alert" className="text-error text-xs font-medium">
                  {fieldErrors.email}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="signup-password"
                className="text-text-primary block text-sm font-medium"
              >
                Password
              </label>
              <Input
                id="signup-password"
                name="password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (fieldErrors.password) {
                    setFieldErrors((prev) => ({ ...prev, password: undefined }));
                  }
                }}
                error={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? "signup-password-error" : undefined}
                placeholder="At least 8 characters"
              />
              {fieldErrors.password ? (
                <p
                  id="signup-password-error"
                  role="alert"
                  className="text-error text-xs font-medium"
                >
                  {fieldErrors.password}
                </p>
              ) : null}
            </div>

            <Button type="submit" size="lg" isLoading={isSubmitting} className="w-full">
              {isSubmitting ? "Creating account..." : "Create account"}
            </Button>
          </CardContent>
        </form>

        <CardFooter className="border-border-subtle bg-surface flex-col items-start gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-text-secondary text-sm">Already have an account?</p>
          <Button asChild variant="outline" size="md" className="w-full sm:w-auto">
            <Link href={loginHref}>Sign in</Link>
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
