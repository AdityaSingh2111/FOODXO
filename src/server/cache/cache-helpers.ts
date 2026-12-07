// src/server/cache/cache-helpers.ts
// Shared cookie-free Next.js unstable_cache and revalidateTag wrappers with unit-test fallbacks.
import "server-only";

import * as nextCache from "next/cache";

/** Runs `fn` under Next.js `unstable_cache` with graceful direct fallback outside Next runtimes. */
export async function runCached<T>(
  fn: () => Promise<T>,
  keyParts: string[],
  options: { readonly revalidate: number; readonly tags: string[] }
): Promise<T> {
  if (typeof nextCache.unstable_cache !== "function") {
    return fn();
  }
  try {
    const cached = nextCache.unstable_cache(fn, keyParts, options);
    return await cached();
  } catch (err: unknown) {
    if (err instanceof Error && err.message.includes("incrementalCache missing")) {
      return fn();
    }
    throw err;
  }
}

/** Triggers surgical `revalidateTag` invalidation safely across Next and unit-test environments. */
export function safeRevalidateTag(tag: string): void {
  try {
    if (typeof nextCache.revalidateTag === "function") {
      nextCache.revalidateTag(tag, "max");
    }
  } catch {
    // No-op in unit tests outside Next.js request lifecycle.
  }
}

/** Triggers `revalidatePath` safely across Next runtimes and isolated unit-test environments. */
export function safeRevalidatePath(path: string): void {
  try {
    if (typeof nextCache.revalidatePath === "function") {
      nextCache.revalidatePath(path);
    }
  } catch {
    // No-op in unit tests outside Next.js request lifecycle.
  }
}
