// src/server/adapters/storage/upload-route-helpers.ts
// Shared server-only multipart upload pre-check (Content-Length -> 413) and error mapper for upload routes.
import "server-only";

import { NextResponse } from "next/server";

import { AppError } from "@/lib/errors/app-error";

import { PayloadTooLargeError, assertRequestContentLengthWithinLimit } from "./image-sanitizer";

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

/** Maps upload validation/auth/payload errors to sanitized JSON responses with exact HTTP codes. */
export function uploadRouteErrorResponse(err: unknown, fallbackMessage: string): NextResponse {
  if (err instanceof PayloadTooLargeError) {
    return NextResponse.json({ ok: false, error: err.message }, { status: 413 });
  }
  if (err instanceof AppError) {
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
