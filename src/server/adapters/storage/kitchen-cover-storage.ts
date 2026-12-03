// src/server/adapters/storage/kitchen-cover-storage.ts
// Server-only helper for sanitizing via sharp (WebP), stripping EXIF/GPS, and promoting cover images
// into public R2 storage under kitchens/<kitchenId>/cover/<uuid>.webp with immutable CDN caching.
import "server-only";

import { randomUUID } from "node:crypto";

import { kitchenCoverUrlSchema, uuidSchema } from "@/lib/validation";

import { PUBLIC_IMMUTABLE_CACHE_CONTROL, sanitizeAndOptimizeImage } from "./image-sanitizer";
import { isR2StorageConfigured, tryCreateR2PresignedGetUrl } from "./r2-read.adapter";
import {
  assertSafeObjectKey,
  buildPublicR2ObjectUrl,
  createR2PresignedPutUrl,
  DEFAULT_R2_PRESIGN_EXPIRES_SECONDS,
  MAX_DISH_PHOTO_BYTES,
} from "./r2.adapter";

const COVER_MAX_EDGE_PX = 1200;

export type KitchenCoverUploadFailureReason =
  "INVALID_FILE" | "NOT_CONFIGURED" | "PUBLIC_URL_MISSING" | "STORAGE_UNREACHABLE";

export type KitchenCoverUploadResult =
  | { readonly ok: true; readonly objectKey: string; readonly publicUrl: string }
  | { readonly ok: false; readonly reasonCode: KitchenCoverUploadFailureReason };

function logCoverStorageEvent(
  event: string,
  details: Readonly<Record<string, string | number>>
): void {
  if (typeof process !== "undefined" && typeof process.stderr?.write === "function") {
    process.stderr.write(`${JSON.stringify({ level: "warn", event, ...details })}\n`);
  }
}

/** Generates a public immutable object key for a WebP kitchen workspace cover image. */
export function buildKitchenCoverObjectKey(kitchenId: string): string {
  const validKitchenId = uuidSchema.parse(kitchenId);
  return assertSafeObjectKey(`kitchens/${validKitchenId}/cover/${randomUUID()}.webp`);
}

/** Returns a validated public HTTPS URL only when public R2 CDN base URL is configured. */
export function resolveValidatedPublicCoverUrl(
  objectKey: string,
  explicitBaseUrl?: string
): string | null {
  const safeKey = assertSafeObjectKey(objectKey);
  if (safeKey.startsWith("kyc/") || !safeKey.startsWith("kitchens/")) {
    return null;
  }
  const candidate = buildPublicR2ObjectUrl(safeKey, explicitBaseUrl);
  if (!candidate) return null;
  const parsed = kitchenCoverUrlSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

/**
 * Validates image binary & dimensions via `sharp`, strips ALL EXIF/XMP/GPS metadata, converts
 * to WebP (`<= 1200px`), and uploads server-to-R2 into `kitchens/<kitchenId>/cover/<uuid>.webp`.
 */
export async function uploadSanitizedKitchenCoverToR2(input: {
  readonly kitchenId: string;
  readonly bytes: Uint8Array;
}): Promise<KitchenCoverUploadResult> {
  if (input.bytes.byteLength <= 0 || input.bytes.byteLength > MAX_DISH_PHOTO_BYTES) {
    return { ok: false, reasonCode: "INVALID_FILE" };
  }

  let optimized: Awaited<ReturnType<typeof sanitizeAndOptimizeImage>>;
  try {
    optimized = await sanitizeAndOptimizeImage(input.bytes, { maxEdge: COVER_MAX_EDGE_PX });
  } catch {
    return { ok: false, reasonCode: "INVALID_FILE" };
  }

  if (!isR2StorageConfigured()) {
    logCoverStorageEvent("kitchen_cover_upload_skipped", { reasonCode: "NOT_CONFIGURED" });
    return { ok: false, reasonCode: "NOT_CONFIGURED" };
  }

  const objectKey = buildKitchenCoverObjectKey(input.kitchenId);
  const publicUrl = resolveValidatedPublicCoverUrl(objectKey);
  if (!publicUrl) {
    logCoverStorageEvent("kitchen_cover_upload_skipped", { reasonCode: "PUBLIC_URL_MISSING" });
    return { ok: false, reasonCode: "PUBLIC_URL_MISSING" };
  }

  let uploadUrl: string;
  try {
    uploadUrl = createR2PresignedPutUrl({
      objectKey,
      contentType: optimized.contentType,
      fileSizeBytes: optimized.buffer.byteLength,
      cacheControl: PUBLIC_IMMUTABLE_CACHE_CONTROL,
      allowedMimeTypes: ["image/webp"],
      maxSizeBytes: MAX_DISH_PHOTO_BYTES,
      expiresInSeconds: DEFAULT_R2_PRESIGN_EXPIRES_SECONDS,
    }).uploadUrl;
  } catch {
    logCoverStorageEvent("kitchen_cover_upload_failed", { reasonCode: "NOT_CONFIGURED" });
    return { ok: false, reasonCode: "NOT_CONFIGURED" };
  }

  try {
    const bodyCopy = new Uint8Array(optimized.buffer);
    const putRes = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": optimized.contentType,
        "Content-Length": String(bodyCopy.byteLength),
        "Cache-Control": PUBLIC_IMMUTABLE_CACHE_CONTROL,
      },
      body: bodyCopy,
    });
    if (!putRes.ok) {
      logCoverStorageEvent("kitchen_cover_upload_failed", {
        reasonCode: "STORAGE_UNREACHABLE",
        status: putRes.status,
      });
      return { ok: false, reasonCode: "STORAGE_UNREACHABLE" };
    }
    return { ok: true, objectKey, publicUrl };
  } catch {
    logCoverStorageEvent("kitchen_cover_upload_failed", { reasonCode: "STORAGE_UNREACHABLE" });
    return { ok: false, reasonCode: "STORAGE_UNREACHABLE" };
  }
}

/**
 * Safely copies an approved applicant's private `kyc/` kitchen photo into public
 * `kitchens/<id>/cover/` while running `sanitizeAndOptimizeImage()`. Never throws.
 */
export async function promotePrivateKycPhotoToPublicCover(input: {
  readonly sourceKey: string;
  readonly kitchenId: string;
}): Promise<string | null> {
  try {
    const safeSourceKey = assertSafeObjectKey(input.sourceKey);
    if (!safeSourceKey.startsWith("kyc/") || !isR2StorageConfigured()) {
      return null;
    }
    const signedGetUrl = tryCreateR2PresignedGetUrl(safeSourceKey, 120);
    if (!signedGetUrl) return null;

    const fetchRes = await fetch(signedGetUrl, { cache: "no-store" });
    if (!fetchRes.ok) {
      logCoverStorageEvent("kitchen_cover_promote_fetch_failed", { status: fetchRes.status });
      return null;
    }

    const bytes = new Uint8Array(await fetchRes.arrayBuffer());
    const uploaded = await uploadSanitizedKitchenCoverToR2({
      kitchenId: input.kitchenId,
      bytes,
    });
    return uploaded.ok ? uploaded.publicUrl : null;
  } catch {
    logCoverStorageEvent("kitchen_cover_promote_error", { reasonCode: "STORAGE_UNREACHABLE" });
    return null;
  }
}
