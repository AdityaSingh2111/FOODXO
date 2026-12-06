// tests/unit/r2-presign.test.ts
// Unit tests for zero-dependency Cloudflare R2 AWS SigV4 presigning, strict MIME/size/path
// guards, private KYC vs public dish URL Server Actions, and sanitized /api/health output.

import { createHash, createHmac } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { AppError } from "@/lib/errors/app-error";
import { tryCreateR2PresignedGetUrl } from "@/server/adapters/storage/r2-read.adapter";
import {
  DISH_PHOTO_ALLOWED_MIME_TYPES,
  KYC_DOCUMENT_ALLOWED_MIME_TYPES,
  MAX_DISH_PHOTO_BYTES,
  MAX_KYC_DOCUMENT_BYTES,
  assertAllowedUploadSpec,
  assertSafeObjectKey,
  buildChefDocumentObjectKey,
  buildDishPhotoObjectKey,
  createR2PresignedPutUrl,
} from "@/server/adapters/storage/r2.adapter";

const TEST_CREDENTIALS = {
  accountId: "abc12345def67890",
  accessKeyId: "test-access-key-id",
  secretAccessKey: "test-secret-access-key-0123456789",
  bucketName: "homefood-media-test",
  publicBaseUrl: "https://media.example.test",
};

function computeExpectedSigV4(params: {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  objectKey: string;
  contentType: string;
  fileSizeBytes: number;
  amzDate: string;
  expiresInSeconds: number;
}): string {
  const dateStamp = params.amzDate.slice(0, 8);
  const host = `${params.accountId}.r2.cloudflarestorage.com`;
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
  const canonicalUri = `/${params.bucketName}/${params.objectKey}`;
  const queryPairs: ReadonlyArray<readonly [string, string]> = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${params.accessKeyId}/${credentialScope}`],
    ["X-Amz-Date", params.amzDate],
    ["X-Amz-Expires", String(params.expiresInSeconds)],
    ["X-Amz-SignedHeaders", "content-length;content-type;host"],
  ];
  const query = queryPairs
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");

  const canonicalRequest = [
    "PUT",
    canonicalUri,
    query,
    `content-length:${String(params.fileSizeBytes)}\ncontent-type:${params.contentType}\nhost:${host}\n`,
    "content-length;content-type;host",
    "UNSIGNED-PAYLOAD",
  ].join("\n");

  const canonicalHash = createHash("sha256").update(canonicalRequest, "utf8").digest("hex");
  const stringToSign = ["AWS4-HMAC-SHA256", params.amzDate, credentialScope, canonicalHash].join(
    "\n"
  );

  const kDate = createHmac("sha256", `AWS4${params.secretAccessKey}`).update(dateStamp).digest();
  const kRegion = createHmac("sha256", kDate).update("auto").digest();
  const kService = createHmac("sha256", kRegion).update("s3").digest();
  const kSigning = createHmac("sha256", kService).update("aws4_request").digest();
  return createHmac("sha256", kSigning).update(stringToSign).digest("hex");
}

describe("Cloudflare R2 SigV4 Presigner", () => {
  it("produces deterministic AWS4-HMAC-SHA256 presigned PUT URLs matching independent SigV4 computation", () => {
    const fixedDate = new Date("2026-11-29T04:55:00.000Z");
    const objectKey = "kitchens/11111111-1111-4111-8111-111111111111/dishes/dish-01.webp";

    const resultA = createR2PresignedPutUrl({
      objectKey,
      contentType: "image/webp",
      fileSizeBytes: 245760,
      now: fixedDate,
      credentials: TEST_CREDENTIALS,
    });
    const resultB = createR2PresignedPutUrl({
      objectKey,
      contentType: "image/webp",
      fileSizeBytes: 245760,
      now: fixedDate,
      credentials: TEST_CREDENTIALS,
    });

    expect(resultA.uploadUrl).toBe(resultB.uploadUrl);
    expect(resultA.method).toBe("PUT");
    expect(resultA.expiresInSeconds).toBe(120);
    expect(resultA.signedHeaders).toEqual({
      "content-type": "image/webp",
      "content-length": "245760",
    });

    const parsed = new URL(resultA.uploadUrl);
    expect(parsed.protocol).toBe("https:");
    expect(parsed.host).toBe(`${TEST_CREDENTIALS.accountId}.r2.cloudflarestorage.com`);
    expect(parsed.pathname).toBe(`/${TEST_CREDENTIALS.bucketName}/${objectKey}`);
    expect(parsed.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
    expect(parsed.searchParams.get("X-Amz-Credential")).toBe(
      `${TEST_CREDENTIALS.accessKeyId}/20261129/auto/s3/aws4_request`
    );
    expect(parsed.searchParams.get("X-Amz-Date")).toBe("20261129T045500Z");
    expect(parsed.searchParams.get("X-Amz-Expires")).toBe("120");
    expect(parsed.searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;content-type;host");

    const expectedSig = computeExpectedSigV4({
      ...TEST_CREDENTIALS,
      objectKey,
      contentType: "image/webp",
      fileSizeBytes: 245760,
      amzDate: "20261129T045500Z",
      expiresInSeconds: 120,
    });
    expect(parsed.searchParams.get("X-Amz-Signature")).toBe(expectedSig);
  });

  it("rejects disallowed MIME types, oversized uploads, invalid expiry, and path traversal keys", () => {
    for (const [spec, shouldThrow] of [
      [
        {
          contentType: "image/svg+xml",
          fileSizeBytes: 1024,
          allowedMimeTypes: DISH_PHOTO_ALLOWED_MIME_TYPES,
          maxSizeBytes: MAX_DISH_PHOTO_BYTES,
        },
        true,
      ],
      [
        {
          contentType: "text/html",
          fileSizeBytes: 512,
          allowedMimeTypes: KYC_DOCUMENT_ALLOWED_MIME_TYPES,
          maxSizeBytes: MAX_KYC_DOCUMENT_BYTES,
        },
        true,
      ],
      [
        {
          contentType: "image/jpeg",
          fileSizeBytes: MAX_DISH_PHOTO_BYTES + 1,
          allowedMimeTypes: DISH_PHOTO_ALLOWED_MIME_TYPES,
          maxSizeBytes: MAX_DISH_PHOTO_BYTES,
        },
        true,
      ],
      [
        {
          contentType: "application/pdf",
          fileSizeBytes: MAX_KYC_DOCUMENT_BYTES + 1,
          allowedMimeTypes: KYC_DOCUMENT_ALLOWED_MIME_TYPES,
          maxSizeBytes: MAX_KYC_DOCUMENT_BYTES,
        },
        true,
      ],
    ] as const) {
      if (shouldThrow) expect(() => assertAllowedUploadSpec(spec)).toThrowError(AppError);
    }
    for (const badKey of [
      "../etc/passwd",
      "kitchens/../../secrets.jpg",
      "/leading/slash.png",
      "kitchens\\backslash.png",
      "kitchens//double.png",
      "kitchens/file.jpg?inject=1",
      "kitchens/control\u0000char.png",
      "single-segment.png",
    ])
      expect(() => assertSafeObjectKey(badKey)).toThrowError(AppError);
    for (const exp of [30, 600]) {
      expect(() =>
        createR2PresignedPutUrl({
          objectKey: "kitchens/11111111-1111-4111-8111-111111111111/dishes/item.png",
          contentType: "image/png",
          fileSizeBytes: 2048,
          expiresInSeconds: exp,
          credentials: TEST_CREDENTIALS,
        })
      ).toThrowError(AppError);
    }
  });

  it("generates scoped keys and hardens presigned GET to kyc/, clamped TTL, and attachment", () => {
    const kitchenId = "11111111-1111-4111-8111-111111111111";
    expect(buildDishPhotoObjectKey(kitchenId, "image/png")).toMatch(
      /^kitchens\/11111111-1111-4111-8111-111111111111\/dishes\/[0-9a-f-]{36}\.png$/
    );
    const kycKey = buildChefDocumentObjectKey(kitchenId, "fssai_certificate", "application/pdf");
    expect(kycKey).toMatch(
      /^kyc\/11111111-1111-4111-8111-111111111111\/fssai_certificate\/[0-9a-f-]{36}\.pdf$/
    );

    vi.stubEnv("R2_ACCOUNT_ID", TEST_CREDENTIALS.accountId);
    vi.stubEnv("R2_ACCESS_KEY_ID", TEST_CREDENTIALS.accessKeyId);
    vi.stubEnv("R2_SECRET_ACCESS_KEY", TEST_CREDENTIALS.secretAccessKey);
    vi.stubEnv("R2_BUCKET_NAME", TEST_CREDENTIALS.bucketName);
    expect(() => tryCreateR2PresignedGetUrl("kitchens/111/dishes/a.png")).toThrowError(AppError);
    const getLow = new URL(tryCreateR2PresignedGetUrl(kycKey, 5)!);
    const getHigh = new URL(tryCreateR2PresignedGetUrl(kycKey, 999)!);
    expect(getLow.searchParams.get("X-Amz-Expires")).toBe("30");
    expect(getLow.searchParams.get("response-content-disposition")).toBe("attachment");
    expect(getHigh.searchParams.get("X-Amz-Expires")).toBe("300");
    vi.unstubAllEnvs();
  });
});

describe("Health Liveness Endpoint", () => {
  it("serves sanitized liveness payload from GET /api/health with no-store caching", async () => {
    vi.doMock("@/server/domains/operations/operations.service", () => ({
      probePostgresHealth: vi.fn().mockResolvedValue(true),
    }));
    const { GET } = await import("@/app/api/health/route");
    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    const body = (await response.json()) as {
      ok: boolean;
      status: string;
      checks: { database: string };
      timestamp: string;
    };
    expect(Object.keys(body).sort()).toEqual(["checks", "ok", "status", "timestamp"]);
    expect(body.ok).toBe(true);
    expect(body.status).toBe("healthy");
    expect(body.checks.database).toBe("ok");
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
    vi.resetModules();
  });
});
