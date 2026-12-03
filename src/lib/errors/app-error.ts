// src/lib/errors/app-error.ts
// Authoritative application error codes, AppError class, and AppResult<T> result contract.
// Ensures structured, typed error handling across domains, repositories, and Server Actions.

export type AppErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "MFA_REQUIRED"
  | "RATE_LIMITED"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "CONFLICT"
  | "OUT_OF_STOCK"
  | "CUTOFF_PASSED"
  | "PRICE_CHANGED"
  | "INVALID_STATE_TRANSITION"
  | "REFUND_EXCEEDS_CAPTURED"
  | "DUPLICATE_UTR"
  | "INTERNAL_ERROR";

export interface AppErrorPayload {
  readonly code: AppErrorCode;
  readonly message: string;
  readonly details?: Record<string, unknown> | undefined;
}

/**
 * Typed domain/application error wrapper carrying a stable `AppErrorCode` and optional metadata.
 */
export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly details: Record<string, unknown> | undefined;

  constructor(code: AppErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.details = details;
  }

  /**
   * Serialises the error into a client-safe plain payload.
   */
  toJSON(): AppErrorPayload {
    return this.details === undefined
      ? { code: this.code, message: this.message }
      : { code: this.code, message: this.message, details: this.details };
  }
}

export type AppResult<T> =
  { readonly ok: true; readonly data: T } | { readonly ok: false; readonly error: AppErrorPayload };

/**
 * Constructs a successful `AppResult<T>`.
 */
export function ok<T>(data: T): AppResult<T> {
  return { ok: true, data };
}

/**
 * Constructs a failed `AppResult<never>` with a typed `AppErrorCode`.
 */
export function err(
  code: AppErrorCode,
  message: string,
  details?: Record<string, unknown>
): AppResult<never> {
  return {
    ok: false,
    error: details === undefined ? { code, message } : { code, message, details },
  };
}

/**
 * Normalises an unknown caught exception into a safe `AppErrorPayload`.
 */
export function toAppErrorPayload(
  error: unknown,
  fallbackMessage = "An unexpected error occurred."
): AppErrorPayload {
  if (error instanceof AppError) {
    return error.toJSON();
  }
  return {
    code: "INTERNAL_ERROR",
    message: fallbackMessage,
  };
}
