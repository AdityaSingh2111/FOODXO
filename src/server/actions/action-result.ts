// src/server/actions/action-result.ts
// Server-only wrapper mapping thrown AppError, ZodError, and unknown exceptions into safe AppResult<T>.
import "server-only";

import { ZodError } from "zod";

import { AppError, err, ok } from "@/lib/errors/app-error";

import type { AppResult } from "@/lib/errors/app-error";

/**
 * Executes a Server Action workflow and normalises any failure into a structured,
 * client-safe `AppResult<T>` without leaking stack traces or SQL internals.
 */
export async function runServerAction<T>(fn: () => Promise<T>): Promise<AppResult<T>> {
  try {
    const data = await fn();
    return ok(data);
  } catch (error: unknown) {
    if (error instanceof AppError) {
      const payload = error.toJSON();
      return payload.details === undefined
        ? err(payload.code, payload.message)
        : err(payload.code, payload.message, payload.details);
    }

    if (error instanceof ZodError) {
      const firstIssueMessage = error.issues[0]?.message?.trim();
      return err(
        "VALIDATION_ERROR",
        firstIssueMessage && firstIssueMessage.length > 0
          ? firstIssueMessage
          : "Submitted input failed validation.",
        {
          issues: error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        }
      );
    }

    return err("INTERNAL_ERROR", "An unexpected error occurred.");
  }
}
