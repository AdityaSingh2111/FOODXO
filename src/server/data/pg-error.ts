// src/server/data/pg-error.ts
// Maps PostgREST and PostgreSQL error payloads into structured, client-safe AppError instances.
// Prevents leaking raw SQL text, table names, or constraint internals across module boundaries.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import { matchPostgresDomainError } from "@/server/data/pg-domain-rules";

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
  return matchPostgresDomainError(code, combinedText);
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
    if (/invalid or unauthorized kyc document key/i.test(combinedText)) {
      return new AppError(
        "FORBIDDEN",
        "One or more uploaded KYC document references are invalid or belong to another account."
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
