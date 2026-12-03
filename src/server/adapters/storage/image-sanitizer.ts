// src/server/adapters/storage/image-sanitizer.ts
// Server-side image validation, EXIF/GPS stripping, and WebP conversion powered by sharp,
// plus strict PDF validation and Content-Length HTTP 413 pre-checks before request buffering.
import "server-only";

import sharp from "sharp";

import { AppError } from "@/lib/errors/app-error";

import { verifyKycMagicBytes } from "./kyc-upload-security";

export const PUBLIC_IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";
export const MAX_SERVER_KYC_PDF_BYTES = 4 * 1024 * 1024;
export const MAX_MULTIPART_OVERHEAD_BYTES = 262_144;

const MIN_IMAGE_DIMENSION_PX = 64;
const MAX_IMAGE_DIMENSION_PX = 8000;
const MAX_INPUT_PIXELS = 64_000_000;

export interface SanitizeImageOptions {
  /** Longest output pixel edge (800 dishes, 1200 covers, 1600 KYC docs). */
  readonly maxEdge: number;
  /** Encoded WebP quality [1..100] (default 82). */
  readonly quality?: number | undefined;
}

export interface SanitizedWebpImage {
  readonly buffer: Uint8Array;
  readonly contentType: "image/webp";
  readonly extension: "webp";
  readonly width: number;
  readonly height: number;
}

/** Typed error signaling HTTP 413 Payload Too Large prior to body buffering. */
export class PayloadTooLargeError extends Error {
  constructor(message = "Uploaded file exceeds server size limit.") {
    super(message);
    this.name = "PayloadTooLargeError";
  }
}

/**
 * Inspects `Content-Length` before calling `request.formData()` or buffering bytes so oversized
 * requests fail fast with `PayloadTooLargeError` (HTTP 413).
 */
export function assertRequestContentLengthWithinLimit(
  request: Request,
  maxPayloadBytes: number
): void {
  const rawHeader = request.headers.get("content-length");
  if (!rawHeader) {
    return;
  }
  const parsed = Number(rawHeader.trim());
  if (!Number.isFinite(parsed) || parsed < 0) {
    return;
  }
  if (parsed > maxPayloadBytes + MAX_MULTIPART_OVERHEAD_BYTES) {
    throw new PayloadTooLargeError("Uploaded file exceeds the maximum allowed payload size.");
  }
}

/**
 * Validates binary magic bytes and image dimensions via `sharp`, auto-orients pixels cleanly,
 * strips ALL EXIF/XMP/IPTC/GPS metadata (omitting `.withMetadata()`), resizes within `maxEdge`,
 * and re-encodes as WebP.
 */
export async function sanitizeAndOptimizeImage(
  bytes: Uint8Array,
  options: SanitizeImageOptions
): Promise<SanitizedWebpImage> {
  if (bytes.byteLength <= 0) {
    throw new AppError("VALIDATION_ERROR", "Uploaded image file is empty.");
  }

  const verifiedMime = verifyKycMagicBytes(bytes);
  if (
    verifiedMime !== "image/jpeg" &&
    verifiedMime !== "image/png" &&
    verifiedMime !== "image/webp"
  ) {
    throw new AppError("VALIDATION_ERROR", "Upload a valid JPEG, PNG, or WebP image file.");
  }

  const inputBuffer = Buffer.from(bytes);
  let width: number | undefined;
  let height: number | undefined;
  try {
    const metadata = await sharp(inputBuffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: "error",
    }).metadata();
    width = metadata.width;
    height = metadata.height;
  } catch {
    throw new AppError(
      "VALIDATION_ERROR",
      "Unable to decode image file. Please try another photo."
    );
  }

  if (
    typeof width !== "number" ||
    typeof height !== "number" ||
    width < MIN_IMAGE_DIMENSION_PX ||
    height < MIN_IMAGE_DIMENSION_PX ||
    width > MAX_IMAGE_DIMENSION_PX ||
    height > MAX_IMAGE_DIMENSION_PX
  ) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Image dimensions must be between ${String(MIN_IMAGE_DIMENSION_PX)}px and ${String(MAX_IMAGE_DIMENSION_PX)}px.`
    );
  }

  const maxEdge = Math.max(MIN_IMAGE_DIMENSION_PX, options.maxEdge);
  const quality = options.quality ?? 82;

  try {
    const { data, info } = await sharp(inputBuffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: "error",
    })
      .rotate()
      .resize({
        width: maxEdge,
        height: maxEdge,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality })
      .toBuffer({ resolveWithObject: true });

    return {
      buffer: new Uint8Array(data),
      contentType: "image/webp",
      extension: "webp",
      width: info.width,
      height: info.height,
    };
  } catch {
    throw new AppError("VALIDATION_ERROR", "Unable to process uploaded image file cleanly.");
  }
}

/**
 * Verifies PDF magic bytes (`%PDF-`), enforces size cap, and rejects active embedded script tokens.
 */
export function validateSanitizedPdf(
  bytes: Uint8Array,
  maxBytes = MAX_SERVER_KYC_PDF_BYTES
): Uint8Array {
  if (bytes.byteLength <= 0 || bytes.byteLength > maxBytes) {
    throw new AppError("VALIDATION_ERROR", "KYC PDF document must be 4 MB or smaller.");
  }
  if (verifyKycMagicBytes(bytes) !== "application/pdf") {
    throw new AppError("VALIDATION_ERROR", "Upload JPEG, PNG, WebP, or PDF documents only.");
  }
  const asciiProbe = Buffer.from(bytes.subarray(0, Math.min(bytes.byteLength, 262_144))).toString(
    "latin1"
  );
  if (/\/(?:JavaScript|JS|Launch)\b/.test(asciiProbe)) {
    throw new AppError("VALIDATION_ERROR", "PDF contains unsupported active scripting actions.");
  }
  return bytes;
}
