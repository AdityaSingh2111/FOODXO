// src/server/domains/kitchens/chef-verification.helpers.ts
// KYC ownership prefix checks and request-safe Next.js revalidation utilities.
import "server-only";

import { revalidatePath } from "next/cache";

import { AppError } from "@/lib/errors/app-error";
import { assertSafeObjectKey } from "@/server/adapters/storage/r2.adapter";

/** Ensures every submitted KYC document object key belongs to the caller's `kyc/{userId}/` prefix. */
export function assertOwnedKycKeys(userId: string, keys: readonly (string | undefined)[]): void {
  const expectedPrefix = `kyc/${userId}/`;
  for (const rawKey of keys) {
    if (!rawKey) continue;
    const safeKey = assertSafeObjectKey(rawKey);
    if (!safeKey.startsWith(expectedPrefix)) {
      throw new AppError("FORBIDDEN", "Uploaded document key does not belong to your account.");
    }
  }
}

/** Revalidates routes cleanly without crashing when invoked outside a Next.js request context. */
export function safeRevalidate(paths: readonly string[]): void {
  for (const path of paths) {
    try {
      revalidatePath(path);
    } catch {
      // No-op when invoked in unit tests outside a Next.js request context.
    }
  }
}
