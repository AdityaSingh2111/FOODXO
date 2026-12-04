// src/server/domains/kitchens/kitchen-media.service.ts
// Authenticated chef server-side upload workflows for dish photos and staged kitchen workspace covers.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import { uploadSanitizedDishPhotoToR2 } from "@/server/adapters/storage/dish-photo-storage";
import {
  MAX_SERVER_KYC_PDF_BYTES,
  sanitizeAndOptimizeImage,
} from "@/server/adapters/storage/image-sanitizer";
import { isR2StorageConfigured } from "@/server/adapters/storage/r2-read.adapter";
import {
  DEFAULT_R2_PRESIGN_EXPIRES_SECONDS,
  MAX_DISH_PHOTO_BYTES,
  buildChefDocumentObjectKey,
  createR2PresignedPutUrl,
} from "@/server/adapters/storage/r2.adapter";
import { authorize } from "@/server/auth/authorize";
import { getKitchenByOwnerId } from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { submitChefVerificationUpdate } from "@/server/domains/kitchens/chef-verification.service";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type { PublicKitchenRow } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type ChefCoverUploadOutcome =
  | {
      readonly ok: true;
      readonly pendingApproval: true;
      readonly objectKey: string;
      readonly kitchen: PublicKitchenRow;
    }
  | { readonly ok: false; readonly reasonCode: string; readonly error: string };

export type ChefDishPhotoUploadOutcome =
  | {
      readonly ok: true;
      readonly objectKey: string;
      readonly publicUrl: string | null;
    }
  | { readonly ok: false; readonly reasonCode: string; readonly error: string };

/**
 * Authenticates chef kitchen ownership, validates & strips EXIF/GPS via `sharp` (`<= 800px` WebP),
 * and uploads dish photography directly from Node server to public R2 CDN storage.
 */
export async function uploadChefDishPhotoBytes(
  bytes: Uint8Array,
  client?: TypedSupabaseClient
): Promise<ChefDishPhotoUploadOutcome> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "chef", client: db });
  await enforceActionRateLimit(
    { key: `upload:dish:user:${actor.userId}`, limit: 15, windowSeconds: 300 },
    "Too many dish photo uploads. Please wait a few minutes and try again."
  );
  const kitchen = await getKitchenByOwnerId(db, actor.userId);
  if (!kitchen) {
    throw new AppError("NOT_FOUND", "No kitchen profile is registered for this chef account.");
  }
  if (kitchen.status === "suspended" || kitchen.status === "archived") {
    throw new AppError(
      "FORBIDDEN",
      "Suspended or archived kitchens cannot upload new dish photographs."
    );
  }
  if (bytes.byteLength <= 0 || bytes.byteLength > MAX_DISH_PHOTO_BYTES) {
    throw new AppError("VALIDATION_ERROR", "Dish photograph must be 5 MB or smaller.");
  }

  return uploadSanitizedDishPhotoToR2({ kitchenId: kitchen.id, bytes });
}

/**
 * Validates, converts to WebP (`<= 1200px`, EXIF/GPS stripped via `sharp`), stores the kitchen
 * workspace photo in private `kyc/<userId>/kitchen_photo/`, and stages a verification request.
 */
export async function uploadChefKitchenCoverBytes(
  bytes: Uint8Array,
  client?: TypedSupabaseClient
): Promise<ChefCoverUploadOutcome> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "chef", client: db });
  await enforceActionRateLimit(
    { key: `upload:cover:user:${actor.userId}`, limit: 15, windowSeconds: 300 },
    "Too many workspace cover uploads. Please wait a few minutes and try again."
  );
  const kitchen = await getKitchenByOwnerId(db, actor.userId);
  if (!kitchen) {
    throw new AppError("NOT_FOUND", "No kitchen profile is registered for this chef account.");
  }
  if (kitchen.status !== "approved") {
    throw new AppError("FORBIDDEN", "Only approved kitchens can submit workspace photos.");
  }

  if (bytes.byteLength <= 0 || bytes.byteLength > MAX_SERVER_KYC_PDF_BYTES) {
    throw new AppError("VALIDATION_ERROR", "Upload a JPG, PNG, or WebP kitchen photo under 4 MB.");
  }

  const optimized = await sanitizeAndOptimizeImage(bytes, { maxEdge: 1200 });

  if (!isR2StorageConfigured()) {
    return {
      ok: false,
      reasonCode: "NOT_CONFIGURED",
      error: "Online photo submission is temporarily unavailable. Please try again shortly.",
    };
  }

  const objectKey = buildChefDocumentObjectKey(
    actor.userId,
    "kitchen_photo",
    optimized.contentType
  );
  let uploadUrl: string;
  try {
    uploadUrl = createR2PresignedPutUrl({
      objectKey,
      contentType: optimized.contentType,
      fileSizeBytes: optimized.buffer.byteLength,
      allowedMimeTypes: ["image/webp"],
      maxSizeBytes: MAX_DISH_PHOTO_BYTES,
      expiresInSeconds: DEFAULT_R2_PRESIGN_EXPIRES_SECONDS,
    }).uploadUrl;
  } catch {
    return {
      ok: false,
      reasonCode: "NOT_CONFIGURED",
      error: "Online photo submission is temporarily unavailable. Please try again shortly.",
    };
  }

  try {
    const bodyCopy = new Uint8Array(optimized.buffer);
    const putRes = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": optimized.contentType,
        "Content-Length": String(bodyCopy.byteLength),
      },
      body: bodyCopy,
    });
    if (!putRes.ok) {
      return {
        ok: false,
        reasonCode: "STORAGE_UNREACHABLE",
        error: "Online photo submission is temporarily unavailable. Please try again shortly.",
      };
    }
  } catch {
    return {
      ok: false,
      reasonCode: "STORAGE_UNREACHABLE",
      error: "Online photo submission is temporarily unavailable. Please try again shortly.",
    };
  }

  await submitChefVerificationUpdate({ kitchenPhotoKey: objectKey, publishKitchenPhoto: true }, db);
  return { ok: true, pendingApproval: true, objectKey, kitchen };
}
