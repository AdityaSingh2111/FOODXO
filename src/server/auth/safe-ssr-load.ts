// src/server/auth/safe-ssr-load.ts
// Reusable server-only loader wrapper handling auth/MFA redirects and safe SSR fallback states.
import "server-only";

import { redirect } from "next/navigation";

import { routes } from "@/config/routes";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import { AppError } from "@/lib/errors/app-error";

export type SafeSsrLoadResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly kind: "not_found" | "forbidden" | "unavailable" };

function isNextInternalNavigationError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("digest" in error)) {
    return false;
  }
  const digest = (error as { readonly digest?: unknown }).digest;
  return (
    typeof digest === "string" &&
    (digest.startsWith("NEXT_REDIRECT") || digest.startsWith("NEXT_HTTP_ERROR_FALLBACK"))
  );
}

/** Emits a structured single-line stderr diagnostic without PII, tokens, or raw SQL strings. */
export function logSafeSsrWarning(context: string, error: unknown): void {
  const code = error instanceof AppError ? error.code : "UNEXPECTED_ERROR";
  process.stderr.write(`[ssr-guard] context=${context} code=${code}\n`);
}

/**
 * Executes an SSR page data loader safely:
 * - re-throws Next.js `redirect()` / `notFound()` navigation signals
 * - redirects `UNAUTHORIZED` / `MFA_REQUIRED` cleanly to login or AAL2 MFA step-up
 * - maps `NOT_FOUND`, `FORBIDDEN`, and DB/transient errors to typed recoverable fallback states.
 */
export async function loadProtectedSsr<T>(
  loader: () => Promise<T>,
  options: {
    readonly context: string;
    readonly loginNextPath: string;
    readonly mfaNextPath?: string | undefined;
  }
): Promise<SafeSsrLoadResult<T>> {
  try {
    const data = await loader();
    return { ok: true, data };
  } catch (error: unknown) {
    if (isNextInternalNavigationError(error)) {
      throw error;
    }

    if (error instanceof AppError) {
      if (error.code === "UNAUTHORIZED") {
        const safeNext = sanitizeRedirectPath(options.loginNextPath, routes.public.home);
        redirect(`${routes.auth.login}?next=${encodeURIComponent(safeNext)}`);
      }
      if (error.code === "MFA_REQUIRED") {
        const safeMfaNext = sanitizeRedirectPath(
          options.mfaNextPath ?? options.loginNextPath,
          routes.admin.dashboard
        );
        redirect(`${routes.auth.mfaChallenge}?next=${encodeURIComponent(safeMfaNext)}`);
      }
      if (error.code === "NOT_FOUND") {
        return { ok: false, kind: "not_found" };
      }
      logSafeSsrWarning(options.context, error);
      return {
        ok: false,
        kind: error.code === "FORBIDDEN" ? "forbidden" : "unavailable",
      };
    }

    logSafeSsrWarning(options.context, error);
    return { ok: false, kind: "unavailable" };
  }
}
