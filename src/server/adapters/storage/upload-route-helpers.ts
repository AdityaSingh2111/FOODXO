// src/server/adapters/storage/upload-route-helpers.ts
// Shared same-origin guard, Upstash IP rate limit, Content-Length 413 guard, and error mapper.
import "server-only";

import { NextResponse } from "next/server";

import { AppError } from "@/lib/errors/app-error";
import { assertSameOriginRequest } from "@/server/security/origin-guard";
import { buildRateLimitHeaders, checkRateLimit } from "@/server/security/rate-limit";
import { extractClientIpFromHeaders } from "@/server/security/request-meta";

import { PayloadTooLargeError, assertRequestContentLengthWithinLimit } from "./image-sanitizer";

const UPLOAD_IP_LIMIT = 15;
const UPLOAD_WINDOW_SECONDS = 300;

/**
 * Enforces first-party Origin/Referer checks and a `15 req / 5 min` IP rate limit
 * BEFORE reading multipart streams from incoming upload requests.
 */
export async function guardUploadRelayRequest(
  request: Request,
  bucketPrefix: string
): Promise<Readonly<Record<string, string>>> {
  assertSameOriginRequest(request);
  const ip = extractClientIpFromHeaders(request.headers);
  const rate = await checkRateLimit({
    key: `${bucketPrefix}:ip:${ip}`,
    limit: UPLOAD_IP_LIMIT,
    windowSeconds: UPLOAD_WINDOW_SECONDS,
  });
  const headers = buildRateLimitHeaders(rate, UPLOAD_IP_LIMIT);

  if (!rate.allowed) {
    throw new AppError("RATE_LIMITED", "Too many upload attempts. Please wait a few minutes.", {
      retryAfterSeconds: rate.retryAfterSeconds,
      rateHeaders: headers,
    });
  }

  return headers;
}

/**
 * Verifies request `Content-Length` and `Blob.size` BEFORE buffering bytes via `arrayBuffer()`,
 * throwing `PayloadTooLargeError` (HTTP 413) on oversized uploads.
 */
export async function readMultipartUploadBytes(
  request: Request,
  fieldName: string,
  maxBytes: number
): Promise<{ readonly bytes: Uint8Array; readonly formData: FormData }> {
  assertRequestContentLengthWithinLimit(request, maxBytes);
  const formData = await request.formData();
  const entry = formData.get(fieldName);

  if (!(entry instanceof Blob)) {
    throw new AppError("VALIDATION_ERROR", "Select a valid file to upload.");
  }
  if (entry.size > maxBytes) {
    throw new PayloadTooLargeError("Uploaded file exceeds the maximum allowed payload size.");
  }

  const bytes = new Uint8Array(await entry.arrayBuffer());
  if (bytes.byteLength > maxBytes) {
    throw new PayloadTooLargeError("Uploaded file exceeds the maximum allowed payload size.");
  }
  return { bytes, formData };
}

/** Maps upload origin, rate-limit, auth, and payload errors to sanitized JSON responses. */
export function uploadRouteErrorResponse(err: unknown, fallbackMessage: string): NextResponse {
  if (err instanceof PayloadTooLargeError) {
    return NextResponse.json({ ok: false, error: err.message }, { status: 413 });
  }
  if (err instanceof AppError) {
    if (err.code === "RATE_LIMITED") {
      const retryAfter =
        typeof err.details?.retryAfterSeconds === "number" ? err.details.retryAfterSeconds : 60;
      const customHeaders = err.details?.rateHeaders as
        Readonly<Record<string, string>> | undefined;
      return NextResponse.json(
        { ok: false, error: err.message },
        {
          status: 429,
          headers: customHeaders ?? { "Retry-After": String(Math.max(1, retryAfter)) },
        }
      );
    }

    const status =
      err.code === "UNAUTHORIZED"
        ? 401
        : err.code === "FORBIDDEN"
          ? 403
          : err.code === "NOT_FOUND"
            ? 404
            : err.code === "VALIDATION_ERROR"
              ? 400
              : 500;
    return NextResponse.json({ ok: false, error: err.message }, { status });
  }
  return NextResponse.json({ ok: false, error: fallbackMessage }, { status: 400 });
}
