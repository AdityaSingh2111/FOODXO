// src/server/data/pg-error.ts
// Maps PostgREST and PostgreSQL error payloads into structured, client-safe AppError instances.
// Prevents leaking raw SQL text, table names, or constraint internals across module boundaries.
import "server-only";

import { AppError } from "@/lib/errors/app-error";

interface RawPostgresError {
  readonly code?: unknown;
  readonly message?: unknown;
  readonly details?: unknown;
  readonly hint?: unknown;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function extractRawError(error: unknown): RawPostgresError | null {
  if (typeof error !== "object" || error === null) {
    return null;
  }
  return error as RawPostgresError;
}

function mapDomainMessage(code: string, combinedText: string): AppError | null {
  if (/mfa_required|aal2/i.test(combinedText)) {
    return new AppError(
      "MFA_REQUIRED",
      "Multi-factor authentication (aal2) verification is required for this operation."
    );
  }

  if (/out_of_stock|insufficient stock|exceeds max_per_order|stock underflow/i.test(combinedText)) {
    return new AppError("OUT_OF_STOCK", "Requested item quantity exceeds remaining availability.");
  }

  if (/cutoff_passed|cutoff|cut-off|window has passed|window has expired/i.test(combinedText)) {
    return new AppError("CUTOFF_PASSED", "Order or payment window cutoff has already passed.");
  }

  if (/skip_limit_reached/i.test(combinedText)) {
    return new AppError(
      "VALIDATION_ERROR",
      "Maximum skip rollover allowance reached for this subscription."
    );
  }

  if (/plan_validity_exceeded/i.test(combinedText)) {
    return new AppError(
      "VALIDATION_ERROR",
      "Rollover meal date exceeds this subscription's validity window."
    );
  }

  if (/refund_exceeds_captured|exceeds? verified payment amount/i.test(combinedText)) {
    return new AppError(
      "REFUND_EXCEEDS_CAPTURED",
      "Cumulative refund amount cannot exceed the verified payment amount."
    );
  }

  if (/duplicate_utr|submitted_utr|uq_payments_submitted_utr_active/i.test(combinedText)) {
    return new AppError(
      "DUPLICATE_UTR",
      "This 12-digit UTR reference has already been submitted for verification."
    );
  }

  if (/amount_mismatch|refund_amount_mismatch/i.test(combinedText)) {
    return new AppError(
      "PRICE_CHANGED",
      "Payment amount_mismatch: gateway amount does not match expected INR paise total."
    );
  }

  if (/invalid payment currency/i.test(combinedText)) {
    return new AppError(
      "VALIDATION_ERROR",
      "Payment currency_mismatch: only INR payments are accepted."
    );
  }

  if (
    /invalid_state_transition|invalid .*transition|cannot .* from status|not awaiting_payment|must be in requested|must be in approved|cannot be actioned from status|cannot be edited or resubmitted|submitted or approved application cannot be edited/i.test(
      combinedText
    )
  ) {
    return new AppError(
      "INVALID_STATE_TRANSITION",
      "The requested state transition is not permitted."
    );
  }

  if (
    /inactive user|does not own|not authorised|not authorized|append-only|belongs to another account|actor mismatch/i.test(
      combinedText
    )
  ) {
    return new AppError("FORBIDDEN", "You do not have permission to perform this action.");
  }

  if (/not found|does not exist/i.test(combinedText) && code === "P0001") {
    return new AppError("NOT_FOUND", "Requested record was not found.");
  }

  return null;
}

/**
 * Translates an unknown Supabase / PostgREST / PostgreSQL error into a safe typed `AppError`.
 */
export function mapPostgresError(
  error: unknown,
  fallbackMessage = "A database operation could not be completed."
): AppError {
  if (error instanceof AppError) {
    return error;
  }

  const raw = extractRawError(error);
  if (!raw) {
    return new AppError("INTERNAL_ERROR", fallbackMessage);
  }

  const code = asString(raw.code).trim();
  const message = asString(raw.message);
  const details = asString(raw.details);
  const hint = asString(raw.hint);
  const combinedText = `${message} ${details} ${hint}`;

  if (code === "PGRST116") {
    return new AppError("NOT_FOUND", "Requested record was not found.");
  }

  if (code === "PGRST301" || code === "PGRST302") {
    return new AppError("UNAUTHORIZED", "Authentication required.");
  }

  if (code === "23505") {
    if (/utr/i.test(combinedText)) {
      return new AppError(
        "DUPLICATE_UTR",
        "This 12-digit UTR reference has already been submitted for verification."
      );
    }
    if (
      /waitlist_duplicate_area|uq_location_waitlist_user_area|uq_location_waitlist_email_area/i.test(
        combinedText
      )
    ) {
      return new AppError("CONFLICT", "You have already requested kitchens for this area.");
    }
    if (
      /duplicate_fssai|uq_chef_onboarding_fssai_active|uq_kitchens_fssai_active/i.test(combinedText)
    ) {
      return new AppError(
        "CONFLICT",
        "An active chef application or kitchen already uses this FSSAI number."
      );
    }
    if (/chef_kitchen_already_exists/i.test(combinedText)) {
      return new AppError("CONFLICT", "Your account already owns a registered kitchen.");
    }
    if (/localities_slug_key/i.test(combinedText)) {
      return new AppError("CONFLICT", "A locality with this URL slug already exists.");
    }
    return new AppError("CONFLICT", "A conflicting record already exists.");
  }

  if (code === "42501") {
    if (/mfa|aal2/i.test(combinedText)) {
      return new AppError(
        "MFA_REQUIRED",
        "Multi-factor authentication (aal2) verification is required for this operation."
      );
    }
    return new AppError("FORBIDDEN", "You do not have permission to perform this action.");
  }

  if (code === "23503") {
    return new AppError(
      "VALIDATION_ERROR",
      "Referenced record was not found or cannot be deleted."
    );
  }

  if (code === "22P02") {
    return new AppError("VALIDATION_ERROR", "One or more input identifiers are malformed.");
  }

  const mappedDomain = mapDomainMessage(code, combinedText);
  if (mappedDomain) {
    return mappedDomain;
  }

  if (code === "23514" || code === "P0001") {
    return new AppError("VALIDATION_ERROR", "Input failed domain validation constraints.");
  }

  return new AppError("INTERNAL_ERROR", fallbackMessage);
}
