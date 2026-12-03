// src/server/adapters/storage/r2.adapter.ts
// Zero-dependency Cloudflare R2 public CDN URL builder and AWS SigV4 PUT presigner facade.
import "server-only";

import { getClientEnv } from "@/config/env.client";
import { getServerEnv } from "@/config/env.server";
import { AppError } from "@/lib/errors/app-error";

import { signR2PresignedPutUrl } from "./r2-sigv4";
import {
  assertAllowedUploadSpec,
  assertSafeObjectKey,
  buildChefDocumentObjectKey,
  buildDishPhotoObjectKey,
} from "./r2-validation";
import {
  CHEF_KYC_DOCUMENT_TYPES,
  DEFAULT_R2_PRESIGN_EXPIRES_SECONDS,
  DISH_PHOTO_ALLOWED_MIME_TYPES,
  KYC_DOCUMENT_ALLOWED_MIME_TYPES,
  MAX_DISH_PHOTO_BYTES,
  MAX_KYC_DOCUMENT_BYTES,
  MAX_R2_PRESIGN_EXPIRES_SECONDS,
  MIN_R2_PRESIGN_EXPIRES_SECONDS,
} from "./r2.types";

import type {
  ChefKycDocumentType,
  CreateR2PresignedPutUrlParams,
  DishPhotoMimeType,
  KycDocumentMimeType,
  R2Credentials,
  R2PresignedPutUrlResult,
  UploadSpecValidationInput,
} from "./r2.types";

export {
  CHEF_KYC_DOCUMENT_TYPES,
  DEFAULT_R2_PRESIGN_EXPIRES_SECONDS,
  DISH_PHOTO_ALLOWED_MIME_TYPES,
  KYC_DOCUMENT_ALLOWED_MIME_TYPES,
  MAX_DISH_PHOTO_BYTES,
  MAX_KYC_DOCUMENT_BYTES,
  MAX_R2_PRESIGN_EXPIRES_SECONDS,
  MIN_R2_PRESIGN_EXPIRES_SECONDS,
  assertAllowedUploadSpec,
  assertSafeObjectKey,
  buildChefDocumentObjectKey,
  buildDishPhotoObjectKey,
};
export type {
  ChefKycDocumentType,
  CreateR2PresignedPutUrlParams,
  DishPhotoMimeType,
  KycDocumentMimeType,
  R2Credentials,
  R2PresignedPutUrlResult,
  UploadSpecValidationInput,
};

const ACCOUNT_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const BUCKET_NAME_REGEX = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;

/** Resolves Cloudflare R2 credentials from server-only environment configuration. */
export function resolveR2Credentials(): R2Credentials {
  const serverEnv = getServerEnv();
  const clientEnv = getClientEnv();

  const accountId = serverEnv.R2_ACCOUNT_ID ?? serverEnv.CLOUDFLARE_R2_ACCOUNT_ID;
  const accessKeyId = serverEnv.R2_ACCESS_KEY_ID ?? serverEnv.CLOUDFLARE_R2_ACCESS_KEY_ID;
  const secretAccessKey =
    serverEnv.R2_SECRET_ACCESS_KEY ?? serverEnv.CLOUDFLARE_R2_SECRET_ACCESS_KEY;
  const bucketName = serverEnv.R2_BUCKET_NAME ?? serverEnv.CLOUDFLARE_R2_BUCKET_NAME;
  const publicBaseUrl = serverEnv.R2_PUBLIC_BASE_URL ?? clientEnv.NEXT_PUBLIC_R2_PUBLIC_URL;

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
    throw new AppError("INTERNAL_ERROR", "Object storage credentials are not configured.");
  }

  return {
    accountId: accountId.trim(),
    accessKeyId: accessKeyId.trim(),
    secretAccessKey: secretAccessKey.trim(),
    bucketName: bucketName.trim(),
    ...(publicBaseUrl ? { publicBaseUrl: publicBaseUrl.trim() } : {}),
  };
}

/**
 * Resolves a validated public `https://` CDN URL for a non-KYC object key, trimming trailing
 * slashes so URLs never emit double slashes and returning `null` for non-HTTPS or `/kyc/` paths.
 */
export function buildPublicR2ObjectUrl(objectKey: string, explicitBaseUrl?: string): string | null {
  const safeKey = assertSafeObjectKey(objectKey);
  const lowerKey = safeKey.toLowerCase();
  if (lowerKey.startsWith("kyc/") || lowerKey.includes("/kyc/")) {
    return null;
  }

  const rawBaseUrl =
    explicitBaseUrl !== undefined
      ? explicitBaseUrl
      : (getServerEnv().R2_PUBLIC_BASE_URL ?? getClientEnv().NEXT_PUBLIC_R2_PUBLIC_URL);
  const trimmedBase = rawBaseUrl?.trim().replace(/\/+$/, "");
  if (!trimmedBase) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmedBase);
  } catch {
    return null;
  }

  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    parsed.pathname.includes("//") ||
    `${parsed.pathname.toLowerCase()}/`.includes("/kyc/")
  ) {
    return null;
  }

  const normalizedBase = `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
  return `${normalizedBase}/${safeKey}`;
}

/**
 * Signs a Cloudflare R2 `PUT` presigned URL using AWS Signature Version 4 (`AWS4-HMAC-SHA256`).
 */
export function createR2PresignedPutUrl(
  params: CreateR2PresignedPutUrlParams
): R2PresignedPutUrlResult {
  const safeKey = assertSafeObjectKey(params.objectKey);
  const allowedMimeTypes = params.allowedMimeTypes ?? KYC_DOCUMENT_ALLOWED_MIME_TYPES;
  const maxSizeBytes = params.maxSizeBytes ?? MAX_KYC_DOCUMENT_BYTES;
  const { normalizedContentType, fileSizeBytes } = assertAllowedUploadSpec({
    contentType: params.contentType,
    fileSizeBytes: params.fileSizeBytes,
    allowedMimeTypes,
    maxSizeBytes,
  });

  const expiresInSeconds = params.expiresInSeconds ?? DEFAULT_R2_PRESIGN_EXPIRES_SECONDS;
  if (
    !Number.isInteger(expiresInSeconds) ||
    expiresInSeconds < MIN_R2_PRESIGN_EXPIRES_SECONDS ||
    expiresInSeconds > MAX_R2_PRESIGN_EXPIRES_SECONDS
  ) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Presigned expiry must be between ${String(MIN_R2_PRESIGN_EXPIRES_SECONDS)} and ${String(MAX_R2_PRESIGN_EXPIRES_SECONDS)} seconds.`
    );
  }

  const credentials = params.credentials ?? resolveR2Credentials();
  if (!ACCOUNT_ID_REGEX.test(credentials.accountId)) {
    throw new AppError("VALIDATION_ERROR", "Configured R2 account ID format is invalid.");
  }
  if (!BUCKET_NAME_REGEX.test(credentials.bucketName)) {
    throw new AppError("VALIDATION_ERROR", "Configured R2 bucket name format is invalid.");
  }

  const cleanCacheControl = params.cacheControl?.trim();
  return {
    uploadUrl: signR2PresignedPutUrl({
      accountId: credentials.accountId,
      accessKeyId: credentials.accessKeyId,
      secretAccessKey: credentials.secretAccessKey,
      bucketName: credentials.bucketName,
      safeKey,
      normalizedContentType,
      fileSizeBytes,
      ...(cleanCacheControl ? { cacheControl: cleanCacheControl } : {}),
      expiresInSeconds,
      now: params.now ?? new Date(),
    }),
    objectKey: safeKey,
    method: "PUT",
    expiresInSeconds,
    signedHeaders: {
      "content-type": normalizedContentType,
      "content-length": String(fileSizeBytes),
      ...(cleanCacheControl ? { "cache-control": cleanCacheControl } : {}),
    },
  };
}
