// src/server/domains/kitchens/partner-kyc-upload.service.ts
// Server-side KYC upload handler enforcing auth, sharp WebP/EXIF stripping or strict PDF validation, and R2 PUT.
import "server-only";

import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import { PARTNER_KYC_SLOTS } from "@/lib/validation";
import {
  MAX_SERVER_KYC_PDF_BYTES,
  sanitizeAndOptimizeImage,
  validateSanitizedPdf,
} from "@/server/adapters/storage/image-sanitizer";
import { verifyKycMagicBytes } from "@/server/adapters/storage/kyc-upload-security";
import { isR2StorageConfigured } from "@/server/adapters/storage/r2-read.adapter";
import {
  DEFAULT_R2_PRESIGN_EXPIRES_SECONDS,
  KYC_DOCUMENT_ALLOWED_MIME_TYPES,
  MAX_KYC_DOCUMENT_BYTES,
  buildChefDocumentObjectKey,
  createR2PresignedPutUrl,
} from "@/server/adapters/storage/r2.adapter";
import { authorize } from "@/server/auth/authorize";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type { PartnerKycSlot } from "@/lib/validation";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type PartnerKycRelayResult =
  | { readonly ok: true; readonly objectKey: string }
  | {
      readonly ok: false;
      readonly storageUnavailable: true;
      readonly reasonCode: "NOT_CONFIGURED" | "INVALID_CONFIG" | "STORAGE_UNREACHABLE";
    };

const kycSlotSchema = z.enum(PARTNER_KYC_SLOTS);

function logServerUploadUnavailable(
  reasonCode: "NOT_CONFIGURED" | "INVALID_CONFIG" | "STORAGE_UNREACHABLE",
  documentType: PartnerKycSlot,
  status?: number
): void {
  if (typeof process !== "undefined" && typeof process.stderr?.write === "function") {
    process.stderr.write(
      `${JSON.stringify({
        level: "warn",
        event: "partner_kyc_server_upload_unavailable",
        reasonCode,
        documentType,
        ...(status !== undefined ? { status } : {}),
      })}\n`
    );
  }
}

/**
 * Authenticates caller, validates magic bytes & dimensions, strips EXIF/GPS (or validates PDF),
 * optimizes images to `<= 1600px` WebP, and stores in private R2 `kyc/<userId>/<slot>/`.
 */
export async function uploadPartnerKycDocumentViaServer(
  input: { readonly documentType: unknown; readonly bytes: Uint8Array },
  client?: TypedSupabaseClient
): Promise<PartnerKycRelayResult> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  await enforceActionRateLimit(
    { key: `upload:kyc:user:${actor.userId}`, limit: 15, windowSeconds: 300 },
    "Too many document upload attempts. Please wait a few minutes and try again."
  );

  const parsedSlot = kycSlotSchema.safeParse(input.documentType);
  if (!parsedSlot.success) {
    throw new AppError("VALIDATION_ERROR", "Select a valid KYC document slot.");
  }
  const slot = parsedSlot.data;

  if (input.bytes.byteLength <= 0 || input.bytes.byteLength > MAX_KYC_DOCUMENT_BYTES) {
    throw new AppError("VALIDATION_ERROR", "Each KYC document must be 10 MB or smaller.");
  }

  const verifiedMime = verifyKycMagicBytes(input.bytes);
  if (!verifiedMime) {
    throw new AppError("VALIDATION_ERROR", "Upload JPEG, PNG, WebP, or PDF documents only.");
  }

  let storedBytes: Uint8Array;
  let storedMime: "image/webp" | "application/pdf";
  if (verifiedMime === "application/pdf") {
    storedBytes = validateSanitizedPdf(input.bytes, MAX_SERVER_KYC_PDF_BYTES);
    storedMime = "application/pdf";
  } else {
    const optimized = await sanitizeAndOptimizeImage(input.bytes, { maxEdge: 1600 });
    storedBytes = optimized.buffer;
    storedMime = optimized.contentType;
  }

  if (!isR2StorageConfigured()) {
    logServerUploadUnavailable("NOT_CONFIGURED", slot);
    return { ok: false, storageUnavailable: true, reasonCode: "NOT_CONFIGURED" };
  }

  const objectKey = buildChefDocumentObjectKey(actor.userId, slot, storedMime);

  let uploadUrl: string;
  try {
    uploadUrl = createR2PresignedPutUrl({
      objectKey,
      contentType: storedMime,
      fileSizeBytes: storedBytes.byteLength,
      allowedMimeTypes: KYC_DOCUMENT_ALLOWED_MIME_TYPES,
      maxSizeBytes: MAX_KYC_DOCUMENT_BYTES,
      expiresInSeconds: DEFAULT_R2_PRESIGN_EXPIRES_SECONDS,
    }).uploadUrl;
  } catch {
    logServerUploadUnavailable("INVALID_CONFIG", slot);
    return { ok: false, storageUnavailable: true, reasonCode: "INVALID_CONFIG" };
  }

  try {
    const bodyCopy = new Uint8Array(storedBytes);
    const putRes = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": storedMime,
        "Content-Length": String(bodyCopy.byteLength),
      },
      body: bodyCopy,
    });
    if (!putRes.ok) {
      logServerUploadUnavailable("STORAGE_UNREACHABLE", slot, putRes.status);
      return { ok: false, storageUnavailable: true, reasonCode: "STORAGE_UNREACHABLE" };
    }
    return { ok: true, objectKey };
  } catch {
    logServerUploadUnavailable("STORAGE_UNREACHABLE", slot);
    return { ok: false, storageUnavailable: true, reasonCode: "STORAGE_UNREACHABLE" };
  }
}
