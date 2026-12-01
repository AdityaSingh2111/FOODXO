// src/features/auth/mfa-challenge.tsx
// Admin and privileged user TOTP MFA enrollment and challenge-verify component for reaching AAL2.
"use client";

import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { BrandLogo } from "@/components/brand/brand-logo";
import { OfflineGuardBanner } from "@/components/patterns";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  SubmitButton,
  toast,
} from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { totpCodeSchema } from "@/features/auth/auth-schemas";
import { MfaCodeForm } from "@/features/auth/mfa-code-form";
import { useTotpEnrollment } from "@/features/auth/mfa-enrollment-helpers";
import { MfaEnrollmentPanel } from "@/features/auth/mfa-enrollment-panel";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { signOutAction } from "@/server/actions/auth.actions";

export interface MfaChallengeProps {
  /** Whether the user already has a verified TOTP factor (`challenge`) or must enroll first (`enroll`). */
  initialMode: "enroll" | "challenge";
  /** Verified factor ID supplied from server session checks when in `challenge` mode. */
  existingFactorId?: string | null | undefined;
  /** Candidate relative destination URL reached after elevating session assurance to `aal2`. */
  nextPath?: string | undefined;
}

/**
 * Supports TOTP enrollment (rendering GoTrue SVG QR + manual secret) and TOTP verification
 * via `challengeAndVerify()` to elevate authenticated sessions from AAL1 to AAL2.
 */
export function MfaChallenge({ initialMode, existingFactorId, nextPath }: MfaChallengeProps) {
  const router = useRouter();
  const safeNext = sanitizeRedirectPath(nextPath, routes.admin.dashboard);

  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);

  const { factorId, qrCodeUri, manualSecret, isEnrolling, retryEnroll } = useTotpEnrollment(
    initialMode,
    existingFactorId,
    setFormError
  );

  async function handleCopySecret() {
    if (!manualSecret) return;
    try {
      await navigator.clipboard.writeText(manualSecret);
      setCopiedSecret(true);
      toast.success("Setup key copied.");
      window.setTimeout(() => setCopiedSecret(false), 2500);
    } catch {
      toast.error("Copy failed. Select and copy the setup key manually.");
    }
  }

  async function handleVerify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = totpCodeSchema.safeParse(code);
    if (!parsed.success) {
      setCodeError(parsed.error.issues[0]?.message ?? "Enter a valid 6-digit code.");
      return;
    }

    if (!factorId) {
      setFormError("No authenticator factor is ready yet. Reload setup before verifying.");
      return;
    }

    setCodeError(null);
    setIsVerifying(true);

    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId,
        code: parsed.data,
      });

      if (error) {
        const message = error.message || "Invalid or expired verification code.";
        setFormError(message);
        toast.error(message);
        return;
      }

      toast.success("Two-factor authentication verified.");
      router.push(safeNext);
    } catch {
      const fallbackMessage = "Verification failed right now. Please try again.";
      setFormError(fallbackMessage);
      toast.error(fallbackMessage);
    } finally {
      setIsVerifying(false);
    }
  }

  const isEnrollmentView = initialMode === "enroll" && !existingFactorId;

  return (
    <div className="space-y-4">
      <OfflineGuardBanner />

      <Card>
        <CardHeader className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Link
              href={routes.public.home}
              aria-label={brandConfig.name}
              className="focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <BrandLogo variant="full" size="sm" decorative />
            </Link>
            <div className="bg-primary-subtle text-primary inline-flex size-9 items-center justify-center rounded-[var(--radius-lg)]">
              <ShieldCheck aria-hidden="true" className="size-4" />
            </div>
          </div>
          <div className="space-y-1">
            <CardTitle className="text-xl sm:text-2xl">
              {isEnrollmentView ? "Set up two-factor authentication" : "Two-factor verification"}
            </CardTitle>
            <CardDescription>
              {isEnrollmentView
                ? "Scan this QR code in Google Authenticator, 1Password, or Authy, then enter your first 6-digit code."
                : `Enter the 6-digit verification code from your authenticator app to unlock ${brandConfig.name} admin access.`}
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {formError ? (
            <div
              role="alert"
              className="border-error/30 bg-error-bg text-error rounded-[var(--radius-md)] border px-3 py-2.5 text-sm font-medium"
            >
              {formError}
            </div>
          ) : null}

          {isEnrollmentView ? (
            <MfaEnrollmentPanel
              isLoading={isEnrolling}
              qrCodeUri={qrCodeUri}
              manualSecret={manualSecret}
              copiedSecret={copiedSecret}
              onCopySecret={() => void handleCopySecret()}
              onRetry={() => void retryEnroll()}
            />
          ) : null}

          <MfaCodeForm
            code={code}
            codeError={codeError}
            isVerifying={isVerifying}
            isDisabled={isEnrolling || !factorId}
            isEnrollmentView={isEnrollmentView}
            onCodeChange={(digitsOnly) => {
              setCode(digitsOnly);
              if (codeError) setCodeError(null);
            }}
            onSubmit={handleVerify}
          />
        </CardContent>

        <CardFooter className="border-border-subtle bg-surface justify-between border-t pt-4">
          <p className="text-text-tertiary text-xs">
            AAL2 verified session required for admin tools.
          </p>
          <form action={signOutAction}>
            <SubmitButton variant="ghost" size="md" pendingLabel="Signing out…">
              Sign out
            </SubmitButton>
          </form>
        </CardFooter>
      </Card>
    </div>
  );
}
