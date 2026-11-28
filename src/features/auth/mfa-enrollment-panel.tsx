// src/features/auth/mfa-enrollment-panel.tsx
// Focused TOTP QR code and copyable manual secret panel rendered during MFA enrollment.
"use client";

import { Check, Copy } from "lucide-react";
import Image from "next/image";

import { Button, Skeleton } from "@/components/ui";

export interface MfaEnrollmentPanelProps {
  /** Whether initial or retried enrollment request is in progress. */
  isLoading: boolean;
  /** Data URI for the GoTrue-generated TOTP SVG QR code. */
  qrCodeUri: string | null;
  /** Base32 TOTP secret for manual authenticator entry. */
  manualSecret: string | null;
  /** True temporarily after copying the secret key. */
  copiedSecret: boolean;
  /** Copies the manual TOTP secret into clipboard. */
  onCopySecret: () => void;
  /** Retries TOTP factor enrollment when initial setup fails. */
  onRetry: () => void;
}

/**
 * Displays the TOTP enrollment QR image, accessible manual secret copy control,
 * loading skeletons, or a retry trigger on enrollment errors.
 */
export function MfaEnrollmentPanel({
  isLoading,
  qrCodeUri,
  manualSecret,
  copiedSecret,
  onCopySecret,
  onRetry,
}: MfaEnrollmentPanelProps) {
  return (
    <div className="border-border-subtle bg-surface space-y-4 rounded-[var(--radius-lg)] border p-4">
      {isLoading ? (
        <div className="flex flex-col items-center gap-3 py-2">
          <Skeleton className="size-48 rounded-[var(--radius-md)]" />
          <Skeleton className="h-4 w-44" />
        </div>
      ) : qrCodeUri ? (
        <div className="flex flex-col items-center gap-4">
          <div className="border-border-subtle bg-bg rounded-[var(--radius-lg)] border p-3">
            <Image
              unoptimized
              src={qrCodeUri}
              alt="Authenticator app enrollment QR code"
              width={192}
              height={192}
              className="size-48"
            />
          </div>

          {manualSecret ? (
            <div className="w-full space-y-1.5">
              <p className="text-text-secondary text-xs font-medium">
                Unable to scan? Enter this setup key manually:
              </p>
              <div className="border-border-subtle bg-bg flex items-center justify-between gap-2 rounded-[var(--radius-md)] border px-3 py-2">
                <code className="text-text-primary font-mono text-xs break-all select-all">
                  {manualSecret}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={onCopySecret}
                  aria-label={copiedSecret ? "Setup key copied" : "Copy setup key"}
                >
                  {copiedSecret ? (
                    <Check aria-hidden="true" className="size-4" />
                  ) : (
                    <Copy aria-hidden="true" className="size-4" />
                  )}
                  <span>{copiedSecret ? "Copied" : "Copy"}</span>
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col items-start gap-3">
          <p className="text-text-secondary text-sm">QR setup is currently unavailable.</p>
          <Button type="button" variant="outline" size="md" onClick={onRetry}>
            Retry QR setup
          </Button>
        </div>
      )}
    </div>
  );
}
