// src/features/auth/mfa-enrollment-helpers.ts
// Browser TOTP enrollment helpers and hook normalizing QR URIs and clearing stale factors.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

/**
 * Ensures GoTrue SVG QR strings render cleanly inside `<Image unoptimized />`.
 */
export function normalizeQrCodeUri(rawQrCode: string): string {
  const trimmed = rawQrCode.trim();
  if (trimmed.startsWith("data:")) {
    return trimmed;
  }
  return `data:image/svg+xml;utf-8,${encodeURIComponent(trimmed)}`;
}

/**
 * Unenrolls orphaned unverified TOTP factors left by reloads before initiating a fresh `enroll()`.
 */
export async function requestTotpEnrollment() {
  const supabase = createBrowserSupabaseClient();
  const { mfa } = supabase.auth;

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
 * Manages StrictMode-safe initial TOTP enrollment, QR state, and manual retry handler.
 */
export function useTotpEnrollment(
  initialMode: "enroll" | "challenge",
  existingFactorId: string | null | undefined,
  onError: (message: string | null) => void
) {
  const [factorId, setFactorId] = useState<string | null>(existingFactorId ?? null);
  const [qrCodeUri, setQrCodeUri] = useState<string | null>(null);
  const [manualSecret, setManualSecret] = useState<string | null>(null);
  const [isEnrolling, setIsEnrolling] = useState(initialMode === "enroll" && !existingFactorId);
  // Deduplicates React StrictMode double-mount effects so only one TOTP enroll() executes per mount.
  const enrollmentPromiseRef = useRef<ReturnType<typeof requestTotpEnrollment> | null>(null);

  const applyEnrollmentOutcome = useCallback(
    (result: Awaited<ReturnType<typeof requestTotpEnrollment>>) => {
      const { data, error } = result;
      if (error || !data) {
        onError(error?.message ?? "Unable to start two-factor authenticator setup.");
        return;
      }

      setFactorId(data.id);
      if (data.type === "totp") {
        setQrCodeUri(normalizeQrCodeUri(data.totp.qr_code));
        setManualSecret(data.totp.secret);
      }
    },
    [onError]
  );

  useEffect(() => {
    if (initialMode !== "enroll" || existingFactorId) {
      return;
    }

    let cancelled = false;
    enrollmentPromiseRef.current ??= requestTotpEnrollment();

    void enrollmentPromiseRef.current
      .then((result) => {
        if (!cancelled) applyEnrollmentOutcome(result);
      })
      .catch(() => {
        if (!cancelled) onError("Unable to load authenticator QR setup. Please retry.");
      })
      .finally(() => {
        if (!cancelled) setIsEnrolling(false);
      });

    return () => {
      cancelled = true;
    };
  }, [applyEnrollmentOutcome, existingFactorId, initialMode, onError]);

  async function retryEnroll() {
    setIsEnrolling(true);
    onError(null);
    try {
      const nextPromise = requestTotpEnrollment();
      enrollmentPromiseRef.current = nextPromise;
      applyEnrollmentOutcome(await nextPromise);
    } catch {
      onError("Unable to load authenticator QR setup. Please retry.");
    } finally {
      setIsEnrolling(false);
    }
  }

  return { factorId, qrCodeUri, manualSecret, isEnrolling, retryEnroll };
}
