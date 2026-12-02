// src/features/auth/signup-form.tsx
// Minimal registration + Google OAuth card with focus management, mapped errors, and PKCE email callback.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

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
import {
  AuthCardFrame,
  AuthCardHeader,
  AuthFormErrorAlert,
} from "@/features/auth/auth-card-header";
import { mapAuthErrorMessage } from "@/features/auth/auth-errors";
import { extractAuthFieldErrors, signupFormSchema } from "@/features/auth/auth-schemas";
import { PasswordInput } from "@/features/auth/password-input";
import { PolicyConsentLinks } from "@/features/policies/policy-consent-links";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

export interface SignupFormProps {
  /** Candidate relative destination URL propagated through PKCE / OAuth callbacks. */
  nextPath?: string | undefined;
}

type SignupFieldErrors = Partial<Record<"fullName" | "email" | "password", string | undefined>>;

function FieldError({ id, message }: { id: string; message?: string | undefined }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-error text-xs font-medium">
      {message}
    </p>
  );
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
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loginHref =
    safeNext !== routes.public.home
      ? `${routes.auth.login}?next=${encodeURIComponent(safeNext)}`
      : routes.auth.login;

  function validateFieldOnBlur(field: "fullName" | "email" | "password", value: string) {
    if (!value && !fieldErrors[field]) {
      return;
    }
    const check = signupFormSchema.shape[field].safeParse(value);
    setFieldErrors((prev) => ({
      ...prev,
      [field]: check.success ? undefined : check.error.issues[0]?.message,
    }));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    setFormError(null);

    const parsed = signupFormSchema.safeParse({ fullName, email, password });
    if (!parsed.success) {
      const nextErrors = extractAuthFieldErrors(parsed.error, ["fullName", "email", "password"]);
      setFieldErrors(nextErrors);
      if (nextErrors.fullName) {
        fullNameRef.current?.focus();
      } else if (nextErrors.email) {
        emailRef.current?.focus();
      } else if (nextErrors.password) {
        passwordRef.current?.focus();
      }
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
        options: { data: { full_name: parsed.data.fullName }, emailRedirectTo },
      });

      if (signUpError) {
        setFormError(mapAuthErrorMessage(signUpError, "signup"));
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
            <p>
              Open the verification link in your inbox (or spam folder) to activate your account and
              sign in automatically.
            </p>
            <Button asChild size="lg" className="w-full">
              <Link href={loginHref}>Return to sign in</Link>
            </Button>
          </CardContent>
        </Card>
      </AuthCardFrame>
    );
  }

  return (
    <AuthCardFrame>
      <Card className="overflow-hidden shadow-md">
        <AuthCardHeader title="Create account" nextPath={safeNext} onOAuthError={setFormError} />

        <form noValidate onSubmit={handleSubmit}>
          <CardContent className="space-y-4 pt-4">
            <AuthFormErrorAlert message={formError} />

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
                onChange={(event) => {
                  setFullName(event.target.value);
                  if (formError) setFormError(null);
                  if (fieldErrors.fullName) {
                    setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                  }
                }}
                onBlur={() => validateFieldOnBlur("fullName", fullName)}
                error={Boolean(fieldErrors.fullName)}
                aria-describedby={fieldErrors.fullName ? "signup-name-error" : undefined}
                placeholder="Asha Kulkarni"
              />
              <FieldError id="signup-name-error" message={fieldErrors.fullName} />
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
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (formError) setFormError(null);
                  if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }}
                onBlur={() => validateFieldOnBlur("email", email)}
                error={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? "signup-email-error" : undefined}
                placeholder="you@example.com"
              />
              <FieldError id="signup-email-error" message={fieldErrors.email} />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="signup-password"
                className="text-text-primary block text-sm font-medium"
              >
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
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (formError) setFormError(null);
                  if (fieldErrors.password) {
                    setFieldErrors((prev) => ({ ...prev, password: undefined }));
                  }
                }}
                onBlur={() => validateFieldOnBlur("password", password)}
                error={Boolean(fieldErrors.password)}
                aria-describedby={
                  fieldErrors.password ? "signup-password-error" : "signup-password-hint"
                }
                placeholder="At least 8 characters"
              />
              {fieldErrors.password ? (
                <FieldError id="signup-password-error" message={fieldErrors.password} />
              ) : (
                <p id="signup-password-hint" className="text-text-tertiary text-xs">
                  Minimum 8 characters.
                </p>
              )}
            </div>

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
