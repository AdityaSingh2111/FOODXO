// src/server/adapters/storage/r2-validation.ts
// Strict object-key traversal guards, MIME/byte-size allowlists, and scoped R2 key builders.
import "server-only";

import { randomUUID } from "node:crypto";

import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import { uuidSchema } from "@/lib/validation";

import {
  CHEF_KYC_DOCUMENT_TYPES,
  DISH_PHOTO_ALLOWED_MIME_TYPES,
  KYC_DOCUMENT_ALLOWED_MIME_TYPES,
  MAX_DISH_PHOTO_BYTES,
  MAX_KYC_DOCUMENT_BYTES,
} from "./r2.types";

import type {
  ChefKycDocumentType,
  DishPhotoMimeType,
  KycDocumentMimeType,
  UploadSpecValidationInput,
} from "./r2.types";

const MIME_TO_EXTENSION: Readonly<Record<KycDocumentMimeType, string>> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

const CONTROL_CHAR_REGEX = /[\u0000-\u001f\u007f]/;
const SAFE_SEGMENT_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

/**
 * Validates and normalises a server-owned R2 object key, rejecting leading slashes,
 * path traversal (`..`), backslashes, query/fragment delimiters, and control characters.
 */
export function assertSafeObjectKey(rawKey: string): string {
  if (typeof rawKey !== "string" || rawKey.length === 0 || rawKey.length > 500) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Object key must be a non-empty string under 500 chars."
    );
  }

  if (
    rawKey.startsWith("/") ||
    rawKey.endsWith("/") ||
    rawKey.includes("\\") ||
    rawKey.includes("//") ||
    rawKey.includes("?") ||
    rawKey.includes("#") ||
    CONTROL_CHAR_REGEX.test(rawKey)
  ) {
    throw new AppError("VALIDATION_ERROR", "Object key contains disallowed path characters.");
  }

  const segments = rawKey.split("/");
  if (segments.length < 2) {
    throw new AppError("VALIDATION_ERROR", "Object key must include a scoped directory prefix.");
  }

  for (const segment of segments) {
    if (segment === "." || segment === ".." || !SAFE_SEGMENT_REGEX.test(segment)) {
      throw new AppError("VALIDATION_ERROR", "Object key contains an invalid path segment.");
    }
  }

  return rawKey;
}

/** Enforces an explicit MIME allowlist and positive integer byte-size upper bound. */
export function assertAllowedUploadSpec(input: UploadSpecValidationInput): {
  readonly normalizedContentType: KycDocumentMimeType;
  readonly fileSizeBytes: number;
} {
  const normalized = input.contentType.trim().toLowerCase();
  if (!input.allowedMimeTypes.includes(normalized)) {
    throw new AppError("VALIDATION_ERROR", `Unsupported file content type: ${normalized}.`);
  }

  if (
    !Number.isInteger(input.fileSizeBytes) ||
    input.fileSizeBytes <= 0 ||
    input.fileSizeBytes > input.maxSizeBytes
  ) {
    throw new AppError(
      "VALIDATION_ERROR",
      `File size must be between 1 byte and ${String(input.maxSizeBytes)} bytes.`
    );
  }

  if (!(normalized in MIME_TO_EXTENSION)) {
    throw new AppError("VALIDATION_ERROR", `Unsupported upload content type: ${normalized}.`);
  }

  return {
    normalizedContentType: normalized as KycDocumentMimeType,
    fileSizeBytes: input.fileSizeBytes,
  };
}

/** Generates an immutable server-controlled object key for public dish photographs. */
export function buildDishPhotoObjectKey(kitchenId: string, contentType: DishPhotoMimeType): string {
  const validKitchenId = uuidSchema.parse(kitchenId);
  const { normalizedContentType } = assertAllowedUploadSpec({
    contentType,
    fileSizeBytes: 1,
    allowedMimeTypes: DISH_PHOTO_ALLOWED_MIME_TYPES,
    maxSizeBytes: MAX_DISH_PHOTO_BYTES,
  });

  const ext = MIME_TO_EXTENSION[normalizedContentType];
  return assertSafeObjectKey(`kitchens/${validKitchenId}/dishes/${randomUUID()}.${ext}`);
}

/** Generates an immutable server-controlled object key for private chef KYC documents. */
export function buildChefDocumentObjectKey(
  kitchenId: string,
  documentType: ChefKycDocumentType,
  contentType: KycDocumentMimeType
): string {
  const validKitchenId = uuidSchema.parse(kitchenId);
  const validDocType = z.enum(CHEF_KYC_DOCUMENT_TYPES).parse(documentType);
  const { normalizedContentType } = assertAllowedUploadSpec({
    contentType,
    fileSizeBytes: 1,
    allowedMimeTypes: KYC_DOCUMENT_ALLOWED_MIME_TYPES,
    maxSizeBytes: MAX_KYC_DOCUMENT_BYTES,
  });

  const ext = MIME_TO_EXTENSION[normalizedContentType];
  return assertSafeObjectKey(`kyc/${validKitchenId}/${validDocType}/${randomUUID()}.${ext}`);
}
