// tests/unit/partner-kyc-upload.test.ts
// Unit tests for mobile KYC MIME normalization, magic-byte & EXIF stripping, and server relay uploads.

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { normalizeKycContentType, partnerKycUploadRequestSchema } from "@/lib/validation";
import {
  stripImageMetadata,
  verifyKycMagicBytes,
} from "@/server/adapters/storage/kyc-upload-security";

const VALID_USER = {
  userId: "55555555-5555-4555-8555-555555555555",
  fullName: "Sunita Cook",
  phoneE164: "+919876543210",
  roles: ["customer"] as const,
  aal: "aal1" as const,
};

async function createSampleJpegWithExif(): Promise<Uint8Array> {
  const buf = await sharp({
    create: { width: 64, height: 64, channels: 3, background: { r: 210, g: 90, b: 40 } },
  })
    .jpeg({ quality: 82 })
    .withExif({ IFD0: { Make: "TestPhoneCam", Model: "GPS-1" } })
    .toBuffer();
  return new Uint8Array(buf);
}

describe("Partner KYC MIME normalization, magic bytes & server relay", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("normalizes common mobile JPEG/PNG/PDF MIME variants and validates magic bytes", () => {
    expect(normalizeKycContentType("image/jpg")).toBe("image/jpeg");
    expect(normalizeKycContentType("image/pjpeg")).toBe("image/jpeg");
    expect(normalizeKycContentType("IMAGE/JPEG; charset=utf-8")).toBe("image/jpeg");
    expect(normalizeKycContentType("", "Camera_Photo.JPG")).toBe("image/jpeg");
    expect(normalizeKycContentType("", "fssai.pdf")).toBe("application/pdf");
    expect(normalizeKycContentType("image/heic", "photo.heic")).toBeNull();

    const parsed = partnerKycUploadRequestSchema.parse({
      documentType: "fssai_certificate",
      contentType: "image/jpg",
      fileSizeBytes: 256_000,
    });
    expect(parsed.contentType).toBe("image/jpeg");

    expect(verifyKycMagicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(
      verifyKycMagicBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    ).toBe("image/png");
    expect(verifyKycMagicBytes(new TextEncoder().encode("RIFF\x10\x00\x00\x00WEBP"))).toBe(
      "image/webp"
    );
    expect(verifyKycMagicBytes(new TextEncoder().encode("%PDF-1.7"))).toBe("application/pdf");
    expect(verifyKycMagicBytes(new TextEncoder().encode("<html>bad</html>"))).toBeNull();
  });

  it("strips JPEG APP1 EXIF/GPS and PNG eXIf/tEXt chunks at byte level", () => {
    const jpegWithExif = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe1, 0x00, 0x06, 0x45, 0x78, 0x69, 0x66, 0xff, 0xda, 0x00, 0x04, 0x11,
      0x22, 0xff, 0xd9,
    ]);
    const strippedJpeg = stripImageMetadata(jpegWithExif, "image/jpeg");
    expect(Array.from(strippedJpeg)).toEqual([
      0xff, 0xd8, 0xff, 0xda, 0x00, 0x04, 0x11, 0x22, 0xff, 0xd9,
    ]);

    const pngWithText = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x04, 0x74, 0x45, 0x58,
      0x74, 0x47, 0x50, 0x53, 0x31, 0, 0, 0, 0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0,
      0, 0, 0,
    ]);
    const strippedPng = stripImageMetadata(pngWithText, "image/png");
    expect(strippedPng.length).toBe(8 + 12);
    expect(new TextDecoder().decode(strippedPng.subarray(12, 16))).toBe("IEND");
  });

  it("returns storageUnavailable without leaking secrets when R2 is unconfigured or invalid", async () => {
    vi.stubEnv("R2_ACCOUNT_ID", "");
    vi.stubEnv("CLOUDFLARE_R2_ACCOUNT_ID", "");
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    vi.doMock("@/server/auth/authorize", () => ({
      authorize: vi.fn().mockResolvedValue(VALID_USER),
    }));
    vi.doMock("@/server/data/supabase/server", () => ({
      createServerSupabaseClient: vi.fn().mockResolvedValue({}),
    }));

    const { isPartnerKycStorageConfigured } =
      await import("@/server/domains/kitchens/partner-onboarding.service");
    const { uploadPartnerKycDocumentViaServer } =
      await import("@/server/domains/kitchens/partner-kyc-upload.service");

    expect(isPartnerKycStorageConfigured()).toBe(false);
    const jpegBytes = await createSampleJpegWithExif();
    const res = await uploadPartnerKycDocumentViaServer({
      documentType: "fssai_certificate",
      bytes: jpegBytes,
    });
    expect(res).toEqual({
      ok: false,
      storageUnavailable: true,
      reasonCode: "NOT_CONFIGURED",
    });

    vi.stubEnv("R2_ACCOUNT_ID", "bad");
    vi.stubEnv("R2_ACCESS_KEY_ID", "super-secret-access-key");
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "super-secret-token-value");
    vi.stubEnv("R2_BUCKET_NAME", "INVALID_BUCKET");
    const invalidRes = await uploadPartnerKycDocumentViaServer({
      documentType: "identity_proof",
      bytes: jpegBytes,
    });
    expect(invalidRes.ok).toBe(false);
    if (!invalidRes.ok) {
      expect(invalidRes.storageUnavailable).toBe(true);
      expect(["NOT_CONFIGURED", "INVALID_CONFIG"]).toContain(invalidRes.reasonCode);
    }
    const logged = stderrSpy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).not.toContain("super-secret-access-key");
  });

  it("strips EXIF, converts to WebP via sharp, uploads via relay, and falls back on 403", async () => {
    vi.stubEnv("R2_ACCOUNT_ID", "abc12345def67890");
    vi.stubEnv("R2_ACCESS_KEY_ID", "valid-access-key");
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "valid-secret-key-0123456789");
    vi.stubEnv("R2_BUCKET_NAME", "foodxo-kyc-private");

    vi.doMock("@/server/auth/authorize", () => ({
      authorize: vi.fn().mockResolvedValue(VALID_USER),
    }));
    vi.doMock("@/server/data/supabase/server", () => ({
      createServerSupabaseClient: vi.fn().mockResolvedValue({}),
    }));
    let uploadedPayload: Uint8Array | null = null;
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(async (_url: string | URL | Request, init?: RequestInit) => {
        uploadedPayload = init?.body as Uint8Array;
        return new Response(null, { status: 200 });
      })
      .mockResolvedValueOnce(new Response(null, { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);

    const { uploadPartnerKycDocumentViaServer } =
      await import("@/server/domains/kitchens/partner-kyc-upload.service");

    const jpegBytes = await createSampleJpegWithExif();
    const okRes = await uploadPartnerKycDocumentViaServer({
      documentType: "kitchen_photo",
      bytes: jpegBytes,
    });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.objectKey).toMatch(
        /^kyc\/55555555-5555-4555-8555-555555555555\/kitchen_photo\/.+\.webp$/
      );
    }
    expect(uploadedPayload).not.toBeNull();
    const meta = await sharp(uploadedPayload!).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();

    const r2BlockedRes = await uploadPartnerKycDocumentViaServer({
      documentType: "kitchen_photo",
      bytes: jpegBytes,
    });
    expect(r2BlockedRes).toEqual({
      ok: false,
      storageUnavailable: true,
      reasonCode: "STORAGE_UNREACHABLE",
    });

    await expect(
      uploadPartnerKycDocumentViaServer({
        documentType: "kitchen_photo",
        bytes: new TextEncoder().encode("<html>bad</html>"),
      })
    ).rejects.toMatchObject({
      name: "AppError",
      code: "VALIDATION_ERROR",
      message: "Upload JPEG, PNG, WebP, or PDF documents only.",
    });
  });
});
