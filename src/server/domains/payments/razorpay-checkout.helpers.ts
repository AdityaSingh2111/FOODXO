// src/server/domains/payments/razorpay-checkout.helpers.ts
// Payment-window expiration validation and launch-payload helpers for Stage-2 Razorpay checkout.
import "server-only";

import { AppError } from "@/lib/errors/app-error";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/** Rejects checkout initiation once an order or payment expiry window has elapsed. */
export function assertPaymentWindowActive(
  expiresAt: string | null | undefined,
  now: Date = new Date()
): void {
  if (!expiresAt) return;
  const expiresMs = Date.parse(expiresAt);
  if (!Number.isNaN(expiresMs) && expiresMs <= now.getTime()) {
    throw new AppError(
      "INVALID_STATE_TRANSITION",
      "Payment window has expired. Please start a fresh checkout."
    );
  }
}

/** Resolves optional authenticated user email and prefill metadata for Razorpay modal launch. */
export async function resolveCheckoutPrefill(
  db: TypedSupabaseClient,
  fullName: string | null | undefined
): Promise<{ readonly name: string; readonly email?: string | undefined }> {
  const userRes = await db.auth.getUser().catch(() => null);
  const email = userRes?.data.user?.email;
  return {
    name: fullName ?? "Customer",
    ...(email ? { email } : {}),
  };
}
