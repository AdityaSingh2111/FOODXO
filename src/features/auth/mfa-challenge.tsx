// src/features/auth/mfa-challenge.tsx
// Admin and privileged user TOTP MFA enrollment and challenge-verify component for reaching AAL2.
"use client";

import { ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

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
import { totpCodeSchema } from "@/features/auth/auth-schemas";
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

function normalizeQrCodeUri(rawQrCode: string): string {
  const trimmed = rawQrCode.trim();
  if (trimmed.startsWith("data:")) {
    return trimmed;
  }
  return `data:image/svg+xml;utf-8,${encodeURIComponent(trimmed)}`;
}

async function requestTotpEnrollment() {
  const supabase = createBrowserSupabaseClient();
  const { mfa } = supabase.auth;

  // Clear orphaned unverified TOTP factors left by page reloads before calling enroll() so
  // GoTrue never rejects duplicate empty friendly_name setups.
  if (typeof mfa.listFactors === "function" && typeof mfa.unenroll === "function") {
    const listed = await mfa.listFactors();
    const unverifiedTotp = (listed.data?.all ?? []).filter(
      (factor) => factor.factor_type === "totp" && factor.status === "unverified"
    );
    for (const stale of unverifiedTotp) {
      await mfa.unenroll({ factorId: stale.id });
    }
  }

  return mfa.enroll({ factorType: "totp" });
}

/**
 * Supports TOTP enrollment (rendering GoTrue SVG QR + manual secret) and TOTP verification
 * via `challengeAndVerify()` to elevate authenticated sessions from AAL1 to AAL2.
 */
export function MfaChallenge({ initialMode, existingFactorId, nextPath }: MfaChallengeProps) {
  const router = useRouter();
  const safeNext = sanitizeRedirectPath(nextPath, routes.admin.dashboard);

  const [factorId, setFactorId] = useState<string | null>(existingFactorId ?? null);
  const [qrCodeUri, setQrCodeUri] = useState<string | null>(null);
  const [manualSecret, setManualSecret] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isEnrolling, setIsEnrolling] = useState(initialMode === "enroll" && !existingFactorId);
  const [isVerifying, setIsVerifying] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  // Deduplicates React StrictMode double-mount effects so only one TOTP enroll() executes per mount.
  const enrollmentPromiseRef = useRef<ReturnType<typeof requestTotpEnrollment> | null>(null);

  const applyEnrollmentOutcome = useCallback(
    (result: Awaited<ReturnType<typeof requestTotpEnrollment>>) => {
      const { data, error } = result;
      if (error || !data) {
        setFormError(error?.message ?? "Unable to start two-factor authenticator setup.");
        return;
      }

      setFactorId(data.id);
      if (data.type === "totp") {
        setQrCodeUri(normalizeQrCodeUri(data.totp.qr_code));
        setManualSecret(data.totp.secret);
      }
    },
    []
  );

  useEffect(() => {
    if (initialMode !== "enroll" || existingFactorId) {
      return;
    }

    let cancelled = false;
    enrollmentPromiseRef.current ??= requestTotpEnrollment();

    void enrollmentPromiseRef.current
      .then((result) => {
        if (!cancelled) {
          applyEnrollmentOutcome(result);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFormError("Unable to load authenticator QR setup. Please retry.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsEnrolling(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [applyEnrollmentOutcome, existingFactorId, initialMode]);

  async function handleRetryEnroll() {
    setIsEnrolling(true);
    setFormError(null);
    try {
      const nextPromise = requestTotpEnrollment();
      enrollmentPromiseRef.current = nextPromise;
      const result = await nextPromise;
      applyEnrollmentOutcome(result);
    } catch {
      setFormError("Unable to load authenticator QR setup. Please retry.");
    } finally {
      setIsEnrolling(false);
    }
  }

  async function handleCopySecret() {
    if (!manualSecret) {
      return;
    }
    try {
      await navigator.clipboard.writeText(manualSecret);
      setCopiedSecret(true);
      toast.success("Setup key copied.");
      window.setTimeout(() => {
        setCopiedSecret(false);
      }, 2500);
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
      router.refresh();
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
        <CardHeader className="space-y-2">
          <div className="bg-primary-subtle text-primary inline-flex size-10 items-center justify-center rounded-[var(--radius-lg)]">
            <ShieldCheck aria-hidden="true" className="size-5" />
          </div>
          <CardTitle className="text-xl sm:text-2xl">
            {isEnrollmentView ? "Set up two-factor authentication" : "Two-factor verification"}
          </CardTitle>
          <CardDescription>
            {isEnrollmentView
              ? "Scan this QR code in Google Authenticator, 1Password, or Authy, then enter your first 6-digit code."
              : "Enter the 6-digit verification code from your authenticator app to unlock admin access."}
          </CardDescription>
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
              onCopySecret={() => {
                void handleCopySecret();
              }}
              onRetry={() => {
                void handleRetryEnroll();
              }}
            />
          ) : null}

          <form noValidate onSubmit={handleVerify} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="mfa-totp-code"
                className="text-text-primary block text-sm font-medium"
              >
                6-digit authenticator code
              </label>
              <Input
                id="mfa-totp-code"
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(event) => {
                  const digitsOnly = event.target.value.replace(/\D/g, "").slice(0, 6);
                  setCode(digitsOnly);
                  if (codeError) {
                    setCodeError(null);
                  }
                }}
                error={Boolean(codeError)}
                aria-describedby={codeError ? "mfa-totp-code-error" : undefined}
                placeholder="123456"
                className="tabular-nums-currency tracking-widest"
              />
              {codeError ? (
                <p id="mfa-totp-code-error" role="alert" className="text-error text-xs font-medium">
                  {codeError}
                </p>
              ) : null}
            </div>

            <Button
              type="submit"
              size="lg"
              isLoading={isVerifying}
              disabled={isEnrolling || !factorId}
              className="w-full"
            >
              {isVerifying
                ? "Verifying..."
                : isEnrollmentView
                  ? "Activate & verify"
                  : "Verify & continue"}
            </Button>
          </form>
        </CardContent>

        <CardFooter className="border-border-subtle bg-surface justify-between border-t pt-4">
          <p className="text-text-tertiary text-xs">
            AAL2 verified session required for admin tools.
          </p>
          <form action={signOutAction}>
            <Button type="submit" variant="ghost" size="md">
              Sign out
            </Button>
          </form>
        </CardFooter>
      </Card>
    </div>
  );
}
