// src/lib/utils/idempotency.ts
// Client-safe UUID v4 generator for mutation idempotency keys across checkout, payments, and subscriptions.

/**
 * Generates a fresh idempotency key (`crypto.randomUUID()` when available) for a single user mutation attempt.
 */
export function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
