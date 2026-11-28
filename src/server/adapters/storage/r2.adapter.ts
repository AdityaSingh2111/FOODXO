// src/server/adapters/storage/r2.adapter.ts
// Zero-dependency Cloudflare R2 AWS Signature Version 4 (AWS4-HMAC-SHA256) PUT presigner
// with strict object-key traversal guards, MIME allowlists, and byte-size bounds.
import "server-only";

import { createHash, createHmac, randomUUID } from "node:crypto";

import { z } from "zod";

import { getClientEnv } from "@/config/env.client";
import { getServerEnv } from "@/config/env.server";
import { AppError } from "@/lib/errors/app-error";
import { uuidSchema } from "@/lib/validation";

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

const MIME_TO_EXTENSION: Readonly<Record<KycDocumentMimeType, string>> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

const ACCOUNT_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const BUCKET_NAME_REGEX = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
const CONTROL_CHAR_REGEX = /[\u0000-\u001f\u007f]/;
const SAFE_SEGMENT_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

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
  };
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

function formatAmzDate(date: Date): { readonly amzDate: string; readonly dateStamp: string } {
  const iso = date.toISOString();
  // Convert YYYY-MM-DDTHH:MM:SS.sssZ -> YYYYMMDDTHHMMSSZ for SigV4 X-Amz-Date.
  const amzDate = `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
  return {
    amzDate,
    dateStamp: amzDate.slice(0, 8),
  };
}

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

/**
 * Enforces an explicit MIME allowlist and positive integer byte-size upper bound.
 */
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

  // Safe: `normalized` was checked against the caller allowlist and maps to our known upload extensions.
  if (!(normalized in MIME_TO_EXTENSION)) {
    throw new AppError("VALIDATION_ERROR", `Unsupported upload content type: ${normalized}.`);
  }

  return {
    normalizedContentType: normalized as KycDocumentMimeType,
    fileSizeBytes: input.fileSizeBytes,
  };
}

/**
 * Generates an immutable server-controlled object key for public dish photographs.
 */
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

/**
 * Generates an immutable server-controlled object key for private chef KYC documents.
 */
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

/**
 * Resolves Cloudflare R2 credentials from server-only environment configuration.
 */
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
 * Resolves a public CDN URL for an already-validated dish photo object key if configured.
 */
export function buildPublicR2ObjectUrl(objectKey: string, explicitBaseUrl?: string): string | null {
  const safeKey = assertSafeObjectKey(objectKey);
  const baseUrl =
    explicitBaseUrl ??
    getServerEnv().R2_PUBLIC_BASE_URL ??
    getClientEnv().NEXT_PUBLIC_R2_PUBLIC_URL;

  if (!baseUrl) {
    return null;
  }

  return `${baseUrl.replace(/\/+$/, "")}/${safeKey}`;
}

/**
 * Signs a Cloudflare R2 `PUT` presigned URL using AWS Signature Version 4 (`AWS4-HMAC-SHA256`)
 * with `region = "auto"`, `service = "s3"`, and signed `host`, `content-type`, and `content-length` headers.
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

  const region = "auto";
  const service = "s3";
  const host = `${credentials.accountId}.r2.cloudflarestorage.com`;
  const { amzDate, dateStamp } = formatAmzDate(params.now ?? new Date());
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const signedHeaders = "content-length;content-type;host";

  const encodedPath = [
    encodeRfc3986(credentials.bucketName),
    ...safeKey.split("/").map((segment) => encodeRfc3986(segment)),
  ].join("/");
  const canonicalUri = `/${encodedPath}`;

  const rawQueryParams: ReadonlyArray<readonly [string, string]> = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${credentials.accessKeyId}/${credentialScope}`],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", String(expiresInSeconds)],
    ["X-Amz-SignedHeaders", signedHeaders],
  ];
  const queryParams = [...rawQueryParams].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  const canonicalQueryString = queryParams
    .map(([key, value]) => `${encodeRfc3986(key)}=${encodeRfc3986(value)}`)
    .join("&");

  const canonicalHeaders = [
    `content-length:${String(fileSizeBytes)}`,
    `content-type:${normalizedContentType}`,
    `host:${host}`,
  ].join("\n");

  const canonicalRequest = [
    "PUT",
    canonicalUri,
    canonicalQueryString,
    `${canonicalHeaders}\n`,
    signedHeaders,
    "UNSIGNED-PAYLOAD",
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${credentials.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = hmacSha256(kSigning, stringToSign).toString("hex");

  return {
    uploadUrl: `https://${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`,
    objectKey: safeKey,
    method: "PUT",
    expiresInSeconds,
    signedHeaders: {
      "content-type": normalizedContentType,
      "content-length": String(fileSizeBytes),
    },
  };
}
