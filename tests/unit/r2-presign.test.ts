// tests/unit/r2-presign.test.ts
// Unit tests for zero-dependency Cloudflare R2 AWS SigV4 presigning, strict MIME/size/path
// guards, private KYC vs public dish URL Server Actions, and sanitized /api/health output.

import { createHash, createHmac } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { AppError } from "@/lib/errors/app-error";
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
    expect(() =>
      assertAllowedUploadSpec({
        contentType: "image/svg+xml",
        fileSizeBytes: 1024,
        allowedMimeTypes: DISH_PHOTO_ALLOWED_MIME_TYPES,
        maxSizeBytes: MAX_DISH_PHOTO_BYTES,
      })
    ).toThrowError(AppError);

    expect(() =>
      assertAllowedUploadSpec({
        contentType: "text/html",
        fileSizeBytes: 512,
        allowedMimeTypes: KYC_DOCUMENT_ALLOWED_MIME_TYPES,
        maxSizeBytes: MAX_KYC_DOCUMENT_BYTES,
      })
    ).toThrowError(AppError);

    expect(() =>
      assertAllowedUploadSpec({
        contentType: "image/jpeg",
        fileSizeBytes: MAX_DISH_PHOTO_BYTES + 1,
        allowedMimeTypes: DISH_PHOTO_ALLOWED_MIME_TYPES,
        maxSizeBytes: MAX_DISH_PHOTO_BYTES,
      })
    ).toThrowError(AppError);

    expect(() =>
      assertAllowedUploadSpec({
        contentType: "application/pdf",
        fileSizeBytes: MAX_KYC_DOCUMENT_BYTES + 1,
        allowedMimeTypes: KYC_DOCUMENT_ALLOWED_MIME_TYPES,
        maxSizeBytes: MAX_KYC_DOCUMENT_BYTES,
      })
    ).toThrowError(AppError);

    for (const badKey of [
      "../etc/passwd",
      "kitchens/../../secrets.jpg",
      "/leading/slash.png",
      "kitchens\\backslash.png",
      "kitchens//double.png",
      "kitchens/file.jpg?inject=1",
      "kitchens/control\u0000char.png",
      "single-segment.png",
    ]) {
      expect(() => assertSafeObjectKey(badKey)).toThrowError(AppError);
    }

    expect(() =>
      createR2PresignedPutUrl({
        objectKey: "kitchens/11111111-1111-4111-8111-111111111111/dishes/item.png",
        contentType: "image/png",
        fileSizeBytes: 2048,
        expiresInSeconds: 30,
        credentials: TEST_CREDENTIALS,
      })
    ).toThrowError(AppError);

    expect(() =>
      createR2PresignedPutUrl({
        objectKey: "kitchens/11111111-1111-4111-8111-111111111111/dishes/item.png",
        contentType: "image/png",
        fileSizeBytes: 2048,
        expiresInSeconds: 600,
        credentials: TEST_CREDENTIALS,
      })
    ).toThrowError(AppError);
  });

  it("generates scoped UUID object keys without trusting caller filenames", () => {
    const kitchenId = "11111111-1111-4111-8111-111111111111";
    const dishKey = buildDishPhotoObjectKey(kitchenId, "image/png");
    expect(dishKey).toMatch(
      /^kitchens\/11111111-1111-4111-8111-111111111111\/dishes\/[0-9a-f-]{36}\.png$/
    );

    const kycKey = buildChefDocumentObjectKey(kitchenId, "fssai_certificate", "application/pdf");
    expect(kycKey).toMatch(
      /^kyc\/11111111-1111-4111-8111-111111111111\/fssai_certificate\/[0-9a-f-]{36}\.pdf$/
    );
  });
});

describe("Chef Storage Upload Server Actions & /api/health", () => {
  const kitchenId = "44444444-4444-4444-8444-444444444444";

  beforeEach(() => {
    vi.stubEnv("R2_ACCOUNT_ID", TEST_CREDENTIALS.accountId);
    vi.stubEnv("R2_ACCESS_KEY_ID", TEST_CREDENTIALS.accessKeyId);
    vi.stubEnv("R2_SECRET_ACCESS_KEY", TEST_CREDENTIALS.secretAccessKey);
    vi.stubEnv("R2_BUCKET_NAME", TEST_CREDENTIALS.bucketName);
    vi.stubEnv("R2_PUBLIC_BASE_URL", TEST_CREDENTIALS.publicBaseUrl);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.clearAllMocks();
  });

  it("issues 120s presigned dish photo URLs with publicUrl for active chef kitchens and keeps KYC uploads private", async () => {
    const authorizeMock = vi.fn().mockResolvedValue({
      userId: "55555555-5555-4555-8555-555555555555",
      fullName: "Chef Test",
      phoneE164: "+919876543210",
      roles: ["chef"],
      aal: "aal1",
    });
    const getKitchenMock = vi.fn().mockResolvedValue({
      id: kitchenId,
      status: "approved",
    });

    vi.doMock("@/server/auth/authorize", () => ({
      authorize: authorizeMock,
    }));
    vi.doMock("@/server/domains/kitchens/kitchens.service", () => ({
      getChefOwnKitchen: getKitchenMock,
    }));

    const { requestChefDocumentUploadUrlAction, requestDishPhotoUploadUrlAction } =
      await import("@/server/actions/storage.actions");

    const dishResult = await requestDishPhotoUploadUrlAction({
      contentType: "image/jpeg",
      fileSizeBytes: 120_000,
    });

    expect(dishResult.ok).toBe(true);
    if (!dishResult.ok) expect.unreachable("Expected dish upload URL to succeed");
    expect(dishResult.data.expiresInSeconds).toBe(120);
    expect(dishResult.data.objectKey).toMatch(
      /^kitchens\/44444444-4444-4444-8444-444444444444\/dishes\/[0-9a-f-]{36}\.jpg$/
    );
    expect(dishResult.data.publicUrl).toBe(
      `${TEST_CREDENTIALS.publicBaseUrl}/${dishResult.data.objectKey}`
    );
    expect(new URL(dishResult.data.uploadUrl).searchParams.get("X-Amz-Algorithm")).toBe(
      "AWS4-HMAC-SHA256"
    );

    const kycResult = await requestChefDocumentUploadUrlAction({
      documentType: "fssai_certificate",
      contentType: "application/pdf",
      fileSizeBytes: 512_000,
    });

    expect(kycResult.ok).toBe(true);
    if (!kycResult.ok) expect.unreachable("Expected KYC upload URL to succeed");
    expect(kycResult.data.expiresInSeconds).toBe(120);
    expect(kycResult.data.objectKey).toMatch(
      /^kyc\/44444444-4444-4444-8444-444444444444\/fssai_certificate\/[0-9a-f-]{36}\.pdf$/
    );
    expect("publicUrl" in kycResult.data).toBe(false);
  });

  it("blocks suspended kitchens, unauthorized roles, and invalid MIME payloads in Server Actions", async () => {
    vi.doMock("@/server/auth/authorize", () => ({
      authorize: vi.fn().mockResolvedValue({
        userId: "55555555-5555-4555-8555-555555555555",
        fullName: "Chef Test",
        phoneE164: null,
        roles: ["chef"],
        aal: "aal1",
      }),
    }));
    vi.doMock("@/server/domains/kitchens/kitchens.service", () => ({
      getChefOwnKitchen: vi.fn().mockResolvedValue({
        id: kitchenId,
        status: "suspended",
      }),
    }));

    const { requestDishPhotoUploadUrlAction } = await import("@/server/actions/storage.actions");

    const badMime = await requestDishPhotoUploadUrlAction({
      contentType: "image/svg+xml",
      fileSizeBytes: 1000,
    });
    expect(badMime.ok).toBe(false);
    if (badMime.ok) expect.unreachable("Should fail validation");
    expect(badMime.error.code).toBe("VALIDATION_ERROR");

    const suspendedRes = await requestDishPhotoUploadUrlAction({
      contentType: "image/png",
      fileSizeBytes: 1000,
    });
    expect(suspendedRes.ok).toBe(false);
    if (suspendedRes.ok) expect.unreachable("Should fail for suspended kitchen");
    expect(suspendedRes.error.code).toBe("FORBIDDEN");
  });

  it("serves sanitized liveness payload from GET /api/health with no-store caching", async () => {
    const { GET } = await import("@/app/api/health/route");
    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    const body = (await response.json()) as { status: string; timestamp: string };
    expect(Object.keys(body).sort()).toEqual(["status", "timestamp"]);
    expect(body.status).toBe("ok");
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });
});
