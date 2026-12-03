// src/server/security/api-error-response.ts
// Uniform no-store JSON error responder translating Zod and AppError codes into safe HTTP responses.
import "server-only";

import { NextResponse } from "next/server";
import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/** Maps thrown ZodError or AppError values to consistent no-store JSON HTTP status codes. */
export function toApiErrorResponse(
  error: unknown,
  fallbackMessage: string,
  extraHeaders?: Readonly<Record<string, string>>
): NextResponse {
  const headers = extraHeaders ? { ...NO_STORE, ...extraHeaders } : NO_STORE;
  if (error instanceof z.ZodError) {
    return NextResponse.json(
      { error: error.issues[0]?.message ?? fallbackMessage },
      { status: 400, headers }
    );
  }
  if (error instanceof AppError) {
    const status =
      error.code === "UNAUTHORIZED"
        ? 401
        : error.code === "FORBIDDEN"
          ? 403
          : error.code === "NOT_FOUND"
            ? 404
            : error.code === "CONFLICT"
              ? 409
              : error.code === "RATE_LIMITED"
                ? 429
                : 400;
    return NextResponse.json({ error: error.message }, { status, headers });
  }
  return NextResponse.json({ error: fallbackMessage }, { status: 500, headers });
}
