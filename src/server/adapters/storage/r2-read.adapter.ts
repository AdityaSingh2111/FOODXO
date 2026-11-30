// src/server/adapters/storage/r2-read.adapter.ts
// Generates short-lived private AWS4-HMAC-SHA256 R2 GET URLs for admin KYC inspection.
import "server-only";

import { createHash, createHmac } from "node:crypto";

import { AppError } from "@/lib/errors/app-error";

import { assertSafeObjectKey, resolveR2Credentials } from "./r2.adapter";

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

/** Issues a 180s presigned R2 GET URL, or `null` if local R2 storage credentials are unconfigured. */
export function tryCreateR2PresignedGetUrl(
  objectKey: string,
  expiresInSeconds = 180
): string | null {
  const safeKey = assertSafeObjectKey(objectKey);

  let credentials: ReturnType<typeof resolveR2Credentials>;
  try {
    credentials = resolveR2Credentials();
  } catch (err) {
    if (err instanceof AppError && err.message.includes("not configured")) {
      return null;
    }
    throw err;
  }

  const now = new Date();
  const iso = now.toISOString();
  const amzDate = `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
  const dateStamp = amzDate.slice(0, 8);
  const host = `${credentials.accountId}.r2.cloudflarestorage.com`;
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
  const canonicalUri = `/${[encodeRfc3986(credentials.bucketName), ...safeKey.split("/").map(encodeRfc3986)].join("/")}`;

  const rawParams: readonly (readonly [string, string])[] = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${credentials.accessKeyId}/${credentialScope}`],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", String(expiresInSeconds)],
    ["X-Amz-SignedHeaders", "host"],
  ];
  const queryParams = [...rawParams].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  const canonicalQueryString = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join("&");

  const canonicalRequest = [
    "GET",
    canonicalUri,
    canonicalQueryString,
    `host:${host}\n`,
    "host",
    "UNSIGNED-PAYLOAD",
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${credentials.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, "auto");
  const kService = hmacSha256(kRegion, "s3");
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = hmacSha256(kSigning, stringToSign).toString("hex");

  return `https://${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
}

/** Checks cleanly whether R2 private bucket credentials are configured in the server env. */
export function isR2StorageConfigured(): boolean {
  try {
    resolveR2Credentials();
    return true;
  } catch {
    return false;
  }
}
