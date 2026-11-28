// src/server/actions/storage.actions.ts
// Role-gated Server Actions issuing short-lived R2 SigV4 upload URLs for dish photos and chef KYC.
"use server";

import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import { runServerAction } from "@/server/actions/action-result";
import {
  CHEF_KYC_DOCUMENT_TYPES,
  DEFAULT_R2_PRESIGN_EXPIRES_SECONDS,
  DISH_PHOTO_ALLOWED_MIME_TYPES,
  KYC_DOCUMENT_ALLOWED_MIME_TYPES,
  MAX_DISH_PHOTO_BYTES,
  MAX_KYC_DOCUMENT_BYTES,
  buildChefDocumentObjectKey,
  buildDishPhotoObjectKey,
  buildPublicR2ObjectUrl,
  createR2PresignedPutUrl,
} from "@/server/adapters/storage/r2.adapter";
import { authorize } from "@/server/auth/authorize";
import { getChefOwnKitchen } from "@/server/domains/kitchens/kitchens.service";

import type { AppResult } from "@/lib/errors/app-error";

export interface DishPhotoUploadUrlResult {
  readonly uploadUrl: string;
  readonly objectKey: string;
  readonly publicUrl: string | null;
  readonly expiresInSeconds: number;
}

export interface ChefDocumentUploadUrlResult {
  readonly uploadUrl: string;
  readonly objectKey: string;
  readonly expiresInSeconds: number;
}

const normalizedMimeSchema = z.preprocess(
  (value) => (typeof value === "string" ? value.trim().toLowerCase() : value),
  z.string().min(1)
);

const dishPhotoUploadRequestSchema = z.object({
  contentType: normalizedMimeSchema.pipe(z.enum(DISH_PHOTO_ALLOWED_MIME_TYPES)),
  fileSizeBytes: z.number().int().positive().max(MAX_DISH_PHOTO_BYTES),
});

const chefDocumentUploadRequestSchema = z.object({
  documentType: z.enum(CHEF_KYC_DOCUMENT_TYPES),
  contentType: normalizedMimeSchema.pipe(z.enum(KYC_DOCUMENT_ALLOWED_MIME_TYPES)),
  fileSizeBytes: z.number().int().positive().max(MAX_KYC_DOCUMENT_BYTES),
});

/**
 * Generates a short-lived (`120s`) Cloudflare R2 `PUT` presigned URL for an authenticated chef's
 * dish photograph under `kitchens/<kitchenId>/dishes/<uuid>.<ext>`.
 */
export async function requestDishPhotoUploadUrlAction(
  input: unknown
): Promise<AppResult<DishPhotoUploadUrlResult>> {
  return runServerAction(async () => {
    const parsed = dishPhotoUploadRequestSchema.parse(input);
    await authorize({ requiredRole: "chef" });
    const kitchen = await getChefOwnKitchen();

    if (kitchen.status === "suspended" || kitchen.status === "archived") {
      throw new AppError(
        "FORBIDDEN",
        "Suspended or archived kitchens cannot upload new dish photographs."
      );
    }

    const objectKey = buildDishPhotoObjectKey(kitchen.id, parsed.contentType);
    const presigned = createR2PresignedPutUrl({
      objectKey,
      contentType: parsed.contentType,
      fileSizeBytes: parsed.fileSizeBytes,
      allowedMimeTypes: DISH_PHOTO_ALLOWED_MIME_TYPES,
      maxSizeBytes: MAX_DISH_PHOTO_BYTES,
      expiresInSeconds: DEFAULT_R2_PRESIGN_EXPIRES_SECONDS,
    });

    return {
      uploadUrl: presigned.uploadUrl,
      objectKey: presigned.objectKey,
      publicUrl: buildPublicR2ObjectUrl(presigned.objectKey),
      expiresInSeconds: presigned.expiresInSeconds,
    };
  });
}

/**
 * Generates a short-lived (`120s`) private Cloudflare R2 `PUT` presigned URL for an authenticated
 * chef's KYC/FSSAI document under `kyc/<kitchenId>/<documentType>/<uuid>.<ext>` (no public URL).
 */
export async function requestChefDocumentUploadUrlAction(
  input: unknown
): Promise<AppResult<ChefDocumentUploadUrlResult>> {
  return runServerAction(async () => {
    const parsed = chefDocumentUploadRequestSchema.parse(input);
    await authorize({ requiredRole: "chef" });
    const kitchen = await getChefOwnKitchen();

    if (kitchen.status === "archived") {
      throw new AppError("FORBIDDEN", "Archived kitchens cannot upload compliance documents.");
    }

    const objectKey = buildChefDocumentObjectKey(
      kitchen.id,
      parsed.documentType,
      parsed.contentType
    );
    const presigned = createR2PresignedPutUrl({
      objectKey,
      contentType: parsed.contentType,
      fileSizeBytes: parsed.fileSizeBytes,
      allowedMimeTypes: KYC_DOCUMENT_ALLOWED_MIME_TYPES,
      maxSizeBytes: MAX_KYC_DOCUMENT_BYTES,
      expiresInSeconds: DEFAULT_R2_PRESIGN_EXPIRES_SECONDS,
    });

    return {
      uploadUrl: presigned.uploadUrl,
      objectKey: presigned.objectKey,
      expiresInSeconds: presigned.expiresInSeconds,
    };
  });
}
