// src/features/auth/reset-password-form.tsx
// Authenticated password update form reached after PKCE recovery link callback.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  toast,
} from "@/components/ui";
import { routes } from "@/config/routes";
import { AuthCardFrame, AuthFormErrorAlert } from "@/features/auth/auth-card-header";
import { extractAuthFieldErrors, resetPasswordSchema } from "@/features/auth/auth-schemas";
import { PasswordInput } from "@/features/auth/password-input";
import { updatePasswordAction } from "@/server/actions/auth.actions";

type ResetFieldErrors = Partial<Record<"password" | "confirmPassword", string | undefined>>;

/** Renders the set-new-password card for verified recovery sessions or expired-link guidance. */
export function ResetPasswordForm({
  hasSession,
  userEmail,
}: {
  readonly hasSession: boolean;
  readonly userEmail?: string | null | undefined;
}) {
  const router = useRouter();
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ResetFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    setFormError(null);

    const parsed = resetPasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      const nextErrors = extractAuthFieldErrors(parsed.error, ["password", "confirmPassword"]);
      setFieldErrors(nextErrors);
      if (nextErrors.password) passwordRef.current?.focus();
      else if (nextErrors.confirmPassword) confirmRef.current?.focus();
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      const res = await updatePasswordAction({ password: parsed.data.password });
      if (!res.ok) {
        setFormError(res.error.message);
        return;
      }
      toast.success("Password updated successfully.");
      router.push(routes.public.home);
      router.refresh();
    } catch {
      setFormError("Unable to update password right now. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!hasSession) {
    return (
      <AuthCardFrame backFallbackHref={routes.auth.forgotPassword}>
        <Card className="overflow-hidden shadow-md">
          <CardHeader>
            <CardTitle className="text-xl sm:text-2xl">Reset link expired</CardTitle>
            <CardDescription>
              Your password reset session is missing or has expired. Request a fresh link to
              continue.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="lg" className="w-full">
              <Link href={routes.auth.forgotPassword}>Request new reset link</Link>
            </Button>
          </CardContent>
        </Card>
      </AuthCardFrame>
    );
  }

  return (
    <AuthCardFrame backFallbackHref={routes.auth.login}>
      <Card className="overflow-hidden shadow-md">
        <CardHeader>
          <CardTitle className="text-xl sm:text-2xl">Choose a new password</CardTitle>
          <CardDescription>
            Enter a strong password of at least 8 characters to secure your account.
          </CardDescription>
        </CardHeader>

        <form noValidate onSubmit={handleSubmit}>
          {userEmail ? (
            // Read-only hidden username field enables browser & PWA password managers to offer updating the saved credential.
            <input
              type="email"
              name="username"
              autoComplete="username"
              value={userEmail}
              readOnly
              tabIndex={-1}
              aria-hidden="true"
              className="sr-only"
            />
          ) : null}
          <CardContent className="space-y-4">
            <AuthFormErrorAlert message={formError} />

            <div className="space-y-1.5">
              <label htmlFor="new-password" className="text-text-primary block text-sm font-medium">
                New password
              </label>
              <PasswordInput
                ref={passwordRef}
                id="new-password"
                name="password"
                autoComplete="new-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (formError) setFormError(null);
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                }}
                error={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? "new-password-error" : undefined}
                placeholder="At least 8 characters"
              />
              {fieldErrors.password ? (
                <p id="new-password-error" role="alert" className="text-error text-xs font-medium">
                  {fieldErrors.password}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="confirm-password"
                className="text-text-primary block text-sm font-medium"
              >
                Confirm new password
              </label>
              <PasswordInput
                ref={confirmRef}
                id="confirm-password"
                name="confirmPassword"
                autoComplete="new-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={confirmPassword}
                onChange={(event) => {
                  setConfirmPassword(event.target.value);
                  if (formError) setFormError(null);
                  if (fieldErrors.confirmPassword) {
                    setFieldErrors((p) => ({ ...p, confirmPassword: undefined }));
                  }
                }}
                error={Boolean(fieldErrors.confirmPassword)}
                aria-describedby={
                  fieldErrors.confirmPassword ? "confirm-password-error" : undefined
                }
                placeholder="Re-enter your new password"
              />
              {fieldErrors.confirmPassword ? (
                <p
                  id="confirm-password-error"
                  role="alert"
                  className="text-error text-xs font-medium"
                >
                  {fieldErrors.confirmPassword}
                </p>
              ) : null}
            </div>

            <Button type="submit" size="lg" isLoading={isSubmitting} className="w-full">
              {isSubmitting ? "Updating..." : "Update password"}
            </Button>
          </CardContent>
        </form>
      </Card>
    </AuthCardFrame>
  );
}
