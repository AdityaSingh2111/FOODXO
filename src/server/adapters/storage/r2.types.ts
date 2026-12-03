// src/server/adapters/storage/r2.types.ts
// Shared Cloudflare R2 upload allowlists, size bounds, expiry constants, and presign contracts.
import "server-only";

export const DISH_PHOTO_ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const KYC_DOCUMENT_ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export const CHEF_KYC_DOCUMENT_TYPES = [
  "fssai_certificate",
  "identity_proof",
  "address_proof",
  "kitchen_photo",
  "bank_proof",
] as const;

export type DishPhotoMimeType = (typeof DISH_PHOTO_ALLOWED_MIME_TYPES)[number];
export type KycDocumentMimeType = (typeof KYC_DOCUMENT_ALLOWED_MIME_TYPES)[number];
export type ChefKycDocumentType = (typeof CHEF_KYC_DOCUMENT_TYPES)[number];

export const MAX_DISH_PHOTO_BYTES = 5 * 1024 * 1024;
export const MAX_KYC_DOCUMENT_BYTES = 10 * 1024 * 1024;

export const DEFAULT_R2_PRESIGN_EXPIRES_SECONDS = 120;
export const MIN_R2_PRESIGN_EXPIRES_SECONDS = 60;
export const MAX_R2_PRESIGN_EXPIRES_SECONDS = 300;

export interface R2Credentials {
  readonly accountId: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly bucketName: string;
  readonly publicBaseUrl?: string | undefined;
}

export interface UploadSpecValidationInput {
  readonly contentType: string;
  readonly fileSizeBytes: number;
  readonly allowedMimeTypes: readonly string[];
  readonly maxSizeBytes: number;
}

export interface CreateR2PresignedPutUrlParams {
  readonly objectKey: string;
  readonly contentType: string;
  readonly fileSizeBytes: number;
  readonly cacheControl?: string | undefined;
  readonly expiresInSeconds?: number | undefined;
  readonly allowedMimeTypes?: readonly string[] | undefined;
  readonly maxSizeBytes?: number | undefined;
  readonly now?: Date | undefined;
  readonly credentials?: R2Credentials | undefined;
}

export interface R2PresignedPutUrlResult {
  readonly uploadUrl: string;
  readonly objectKey: string;
  readonly method: "PUT";
  readonly expiresInSeconds: number;
  readonly signedHeaders: {
    readonly "content-type": string;
    readonly "content-length": string;
    readonly "cache-control"?: string | undefined;
  };
}
