// tests/unit/partner-kyc-upload.test.ts
// Unit tests for mobile KYC MIME normalization, R2 placeholder/misconfig detection,
// and structured non-secret error logging in requestPartnerKycUploadUrl.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { AppError } from "@/lib/errors/app-error";
import { normalizeKycContentType, partnerKycUploadRequestSchema } from "@/lib/validation";

const VALID_USER = {
  userId: "55555555-5555-4555-8555-555555555555",
  fullName: "Sunita Cook",
  phoneE164: "+919876543210",
  roles: ["customer"] as const,
  aal: "aal1" as const,
};

describe("Partner KYC MIME normalization & presign availability", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("normalizes common mobile JPEG/PNG/PDF MIME variants and rejects unsupported formats", () => {
    expect(normalizeKycContentType("image/jpg")).toBe("image/jpeg");
    expect(normalizeKycContentType("image/pjpeg")).toBe("image/jpeg");
    expect(normalizeKycContentType("IMAGE/JPEG; charset=utf-8")).toBe("image/jpeg");
    expect(normalizeKycContentType("image/x-png")).toBe("image/png");
    expect(normalizeKycContentType("application/x-pdf")).toBe("application/pdf");
    expect(normalizeKycContentType("", "Camera_Photo.JPG")).toBe("image/jpeg");
    expect(normalizeKycContentType("", "fssai.pdf")).toBe("application/pdf");
    expect(normalizeKycContentType("image/heic", "photo.heic")).toBeNull();
    expect(normalizeKycContentType("image/svg+xml")).toBeNull();

    const parsed = partnerKycUploadRequestSchema.parse({
      documentType: "fssai_certificate",
      contentType: "image/jpg",
      fileSizeBytes: 256_000,
    });
    expect(parsed.contentType).toBe("image/jpeg");
  });

  it("returns storageUnavailable: true and logs structured non-secret reason when R2 is unconfigured or placeholder", async () => {
    vi.stubEnv("R2_ACCOUNT_ID", "");
    vi.stubEnv("CLOUDFLARE_R2_ACCOUNT_ID", "");
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    vi.doMock("@/server/auth/authorize", () => ({
      authorize: vi.fn().mockResolvedValue(VALID_USER),
    }));
    vi.doMock("@/server/data/supabase/server", () => ({
      createServerSupabaseClient: vi.fn().mockResolvedValue({}),
    }));

    const { isPartnerKycStorageConfigured, requestPartnerKycUploadUrl } =
      await import("@/server/domains/kitchens/partner-onboarding.service");

    expect(isPartnerKycStorageConfigured()).toBe(false);
    const res = await requestPartnerKycUploadUrl({
      documentType: "fssai_certificate",
      contentType: "image/jpeg",
      fileSizeBytes: 120_000,
    });

    expect(res).toEqual({
      configured: false,
      storageUnavailable: true,
      uploadUrl: null,
      objectKey: null,
      expiresInSeconds: 0,
      reasonCode: "NOT_CONFIGURED",
    });
    expect(stderrSpy).toHaveBeenCalledWith(
      expect.stringContaining('"reasonCode":"NOT_CONFIGURED"')
    );

    vi.stubEnv("CLOUDFLARE_R2_ACCOUNT_ID", "your-r2-account-id-here");
    vi.stubEnv("CLOUDFLARE_R2_ACCESS_KEY_ID", "your-r2-access-key-id-here");
    vi.stubEnv("CLOUDFLARE_R2_SECRET_ACCESS_KEY", "your-r2-secret-access-key-here");
    vi.stubEnv("CLOUDFLARE_R2_BUCKET_NAME", "homefood-food-photos");
    expect(isPartnerKycStorageConfigured()).toBe(false);
  });

  it("returns storageUnavailable: true without leaking secrets when R2 config format is invalid", async () => {
    vi.stubEnv("R2_ACCOUNT_ID", "bad");
    vi.stubEnv("R2_ACCESS_KEY_ID", "super-secret-access-key");
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "super-secret-token-value");
    vi.stubEnv("R2_BUCKET_NAME", "INVALID_BUCKET");
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    vi.doMock("@/server/auth/authorize", () => ({
      authorize: vi.fn().mockResolvedValue(VALID_USER),
    }));
    vi.doMock("@/server/data/supabase/server", () => ({
      createServerSupabaseClient: vi.fn().mockResolvedValue({}),
    }));

    const { isPartnerKycStorageConfigured, requestPartnerKycUploadUrl } =
      await import("@/server/domains/kitchens/partner-onboarding.service");

    expect(isPartnerKycStorageConfigured()).toBe(false);
    const res = await requestPartnerKycUploadUrl({
      documentType: "identity_proof",
      contentType: "image/png",
      fileSizeBytes: 85_000,
    });
    expect(res.configured).toBe(false);
    expect(res.storageUnavailable).toBe(true);
    const logged = stderrSpy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).not.toContain("super-secret-access-key");
    expect(logged).not.toContain("super-secret-token-value");
  });

  it("preserves healthy presigned upload URL generation and enforces authentication", async () => {
    vi.stubEnv("R2_ACCOUNT_ID", "abc12345def67890");
    vi.stubEnv("R2_ACCESS_KEY_ID", "valid-access-key");
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "valid-secret-key-0123456789");
    vi.stubEnv("R2_BUCKET_NAME", "foodxo-kyc-private");

    const authorizeMock = vi.fn().mockResolvedValue(VALID_USER);
    vi.doMock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));
    vi.doMock("@/server/data/supabase/server", () => ({
      createServerSupabaseClient: vi.fn().mockResolvedValue({}),
    }));

    const { isPartnerKycStorageConfigured, requestPartnerKycUploadUrl } =
      await import("@/server/domains/kitchens/partner-onboarding.service");

    expect(isPartnerKycStorageConfigured()).toBe(true);
    const res = await requestPartnerKycUploadUrl({
      documentType: "kitchen_photo",
      contentType: "image/jpg",
      fileSizeBytes: 98_000,
    });
    expect(res.configured).toBe(true);
    expect(res.storageUnavailable).toBe(false);
    expect(res.uploadUrl).toContain("https://abc12345def67890.r2.cloudflarestorage.com/");
    expect(res.objectKey).toMatch(
      /^kyc\/55555555-5555-4555-8555-555555555555\/kitchen_photo\/.+\.jpg$/
    );

    authorizeMock.mockRejectedValueOnce(new AppError("UNAUTHORIZED", "Authentication required."));
    await expect(
      requestPartnerKycUploadUrl({
        documentType: "kitchen_photo",
        contentType: "image/jpeg",
        fileSizeBytes: 50_000,
      })
    ).rejects.toThrowError(AppError);
  });
});
