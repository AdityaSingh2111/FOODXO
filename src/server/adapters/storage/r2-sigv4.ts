// src/server/adapters/storage/r2-sigv4.ts
// AWS Signature Version 4 (AWS4-HMAC-SHA256) PUT presigner primitives for Cloudflare R2.
import "server-only";

import { createHash, createHmac } from "node:crypto";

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

export interface SignR2PutParams {
  readonly accountId: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly bucketName: string;
  readonly safeKey: string;
  readonly normalizedContentType: string;
  readonly fileSizeBytes: number;
  readonly cacheControl?: string | undefined;
  readonly expiresInSeconds: number;
  readonly now: Date;
}

/**
 * Generates an AWS4-HMAC-SHA256 presigned `PUT` URL bound to `host`, `content-type`, `content-length`,
 * and optional `cache-control`.
 */
export function signR2PresignedPutUrl(params: SignR2PutParams): string {
  const region = "auto";
  const service = "s3";
  const host = `${params.accountId}.r2.cloudflarestorage.com`;
  const { amzDate, dateStamp } = formatAmzDate(params.now);
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const cleanCacheControl = params.cacheControl?.trim();
  const signedHeaders = cleanCacheControl
    ? "cache-control;content-length;content-type;host"
    : "content-length;content-type;host";

  const encodedPath = [
    encodeRfc3986(params.bucketName),
    ...params.safeKey.split("/").map((segment) => encodeRfc3986(segment)),
  ].join("/");
  const canonicalUri = `/${encodedPath}`;

  const rawQueryParams: ReadonlyArray<readonly [string, string]> = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${params.accessKeyId}/${credentialScope}`],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", String(params.expiresInSeconds)],
    ["X-Amz-SignedHeaders", signedHeaders],
  ];
  const queryParams = [...rawQueryParams].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  const canonicalQueryString = queryParams
    .map(([key, value]) => `${encodeRfc3986(key)}=${encodeRfc3986(value)}`)
    .join("&");

  const headerLines = [
    ...(cleanCacheControl ? [`cache-control:${cleanCacheControl}`] : []),
    `content-length:${String(params.fileSizeBytes)}`,
    `content-type:${params.normalizedContentType}`,
    `host:${host}`,
  ];
  const canonicalHeaders = headerLines.join("\n");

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

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = hmacSha256(kSigning, stringToSign).toString("hex");

  return `https://${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
}
