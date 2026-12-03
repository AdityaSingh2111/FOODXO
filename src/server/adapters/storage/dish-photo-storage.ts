// src/server/adapters/storage/dish-photo-storage.ts
// Server-only helper sanitizing dish photographs via sharp (WebP <= 800px, EXIF stripped)
// and uploading directly from Node server to public R2 kitchens/<kitchenId>/dishes/<uuid>.webp.
import "server-only";

import { PUBLIC_IMMUTABLE_CACHE_CONTROL, sanitizeAndOptimizeImage } from "./image-sanitizer";
import { isR2StorageConfigured } from "./r2-read.adapter";
import {
  DEFAULT_R2_PRESIGN_EXPIRES_SECONDS,
  MAX_DISH_PHOTO_BYTES,
  buildDishPhotoObjectKey,
  buildPublicR2ObjectUrl,
  createR2PresignedPutUrl,
} from "./r2.adapter";

const DISH_MAX_EDGE_PX = 800;

export type DishPhotoUploadOutcome =
  | {
      readonly ok: true;
      readonly objectKey: string;
      readonly publicUrl: string | null;
    }
  | {
      readonly ok: false;
      readonly reasonCode: "NOT_CONFIGURED" | "STORAGE_UNREACHABLE";
      readonly error: string;
    };

/**
 * Validates dish image bytes + dimensions via `sharp`, strips ALL EXIF/XMP/GPS metadata, converts
 * to `<= 800px` WebP, and writes server-to-R2 with immutable CDN `Cache-Control`.
 */
export async function uploadSanitizedDishPhotoToR2(input: {
  readonly kitchenId: string;
  readonly bytes: Uint8Array;
}): Promise<DishPhotoUploadOutcome> {
  const optimized = await sanitizeAndOptimizeImage(input.bytes, { maxEdge: DISH_MAX_EDGE_PX });

  if (!isR2StorageConfigured()) {
    return {
      ok: false,
      reasonCode: "NOT_CONFIGURED",
      error: "Dish photo storage is temporarily unavailable. Please try again shortly.",
    };
  }

  const objectKey = buildDishPhotoObjectKey(input.kitchenId, optimized.contentType);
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
    return {
      ok: false,
      reasonCode: "NOT_CONFIGURED",
      error: "Dish photo storage is temporarily unavailable. Please try again shortly.",
    };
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
      return {
        ok: false,
        reasonCode: "STORAGE_UNREACHABLE",
        error: "Unable to store dish photograph right now. Please try again.",
      };
    }
    return {
      ok: true,
      objectKey,
      publicUrl: buildPublicR2ObjectUrl(objectKey),
    };
  } catch {
    return {
      ok: false,
      reasonCode: "STORAGE_UNREACHABLE",
      error: "Unable to store dish photograph right now. Please try again.",
    };
  }
}
