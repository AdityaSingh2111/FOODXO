// tests/unit/image-sanitizer-and-relays.test.ts
// Unit tests for sharp EXIF/WebP sanitization, PDF checks, Content-Length 413 guards, and KYC audit logs.

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { routes } from "@/config/routes";
import {
  PUBLIC_IMMUTABLE_CACHE_CONTROL,
  assertRequestContentLengthWithinLimit,
  sanitizeAndOptimizeImage,
  validateSanitizedPdf,
} from "@/server/adapters/storage/image-sanitizer";

describe("Prompt 31-A Image Sanitizer, PDF Validator & Relay Route Security", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("strips EXIF/GPS metadata, bounds dimensions, and converts images to WebP via sharp", async () => {
    const raw = await sharp({
      create: { width: 1200, height: 900, channels: 3, background: { r: 240, g: 110, b: 30 } },
    })
      .jpeg({ quality: 88 })
      .withExif({ IFD0: { Make: "MobileCamera", ImageDescription: "Secret GPS" } })
      .toBuffer();

    const sanitized = await sanitizeAndOptimizeImage(new Uint8Array(raw), { maxEdge: 800 });
    expect(sanitized.contentType).toBe("image/webp");
    expect(sanitized.extension).toBe("webp");
    expect(sanitized.width).toBeLessThanOrEqual(800);
    expect(sanitized.height).toBeLessThanOrEqual(800);

    const outMeta = await sharp(sanitized.buffer).metadata();
    expect(outMeta.format).toBe("webp");
    expect(outMeta.exif).toBeUndefined();

    const tinyImg = await sharp({
      create: { width: 32, height: 32, channels: 3, background: { r: 10, g: 10, b: 10 } },
    })
      .png()
      .toBuffer();
    await expect(
      sanitizeAndOptimizeImage(new Uint8Array(tinyImg), { maxEdge: 800 })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

    await expect(
      sanitizeAndOptimizeImage(new TextEncoder().encode("<svg><script>1</script></svg>"), {
        maxEdge: 800,
      })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("validates PDF header and rejects oversized or embedded-JavaScript PDFs", () => {
    const cleanPdf = new TextEncoder().encode(
      "%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF"
    );
    expect(validateSanitizedPdf(cleanPdf)).toEqual(cleanPdf);

    const activeJsPdf = new TextEncoder().encode(
      "%PDF-1.7\n1 0 obj << /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >> endobj"
    );
    expect(() => validateSanitizedPdf(activeJsPdf)).toThrowError(/scripting/i);
    const tailJsPdf = new TextEncoder().encode(
      `%PDF-1.7\n${" ".repeat(270_000)}1 0 obj << /JS (app.alert(1)) >> endobj\n%%EOF`
    );
    expect(() => validateSanitizedPdf(tailJsPdf)).toThrowError(/scripting/i);
    expect(() => validateSanitizedPdf(new TextEncoder().encode("not a pdf"))).toThrowError(
      /PDF documents only/i
    );
    expect(() => validateSanitizedPdf(cleanPdf, 16)).toThrowError(/4 MB or smaller/i);
  });

  it("enforces Content-Length 413 pre-check across all three upload relay routes before buffering", async () => {
    const dishRoute = await import("@/app/api/chef/dish-photo-upload/route");
    const kycRoute = await import("@/app/api/partner/kyc-upload/route");
    const coverRoute = await import("@/app/api/chef/cover-upload/route");

    expect(() =>
      assertRequestContentLengthWithinLimit(
        new Request("https://foodxo.test/api/test", {
          method: "POST",
          headers: { "Content-Length": String(6 * 1024 * 1024) },
        }),
        4 * 1024 * 1024
      )
    ).toThrowError(/maximum allowed payload size/i);

    for (const handler of [dishRoute.POST, kycRoute.POST, coverRoute.POST]) {
      const formDataSpy = vi.fn();
      const oversizedReq = new Request("https://foodxo.test/api/upload", {
        method: "POST",
        headers: { "Content-Length": String(6 * 1024 * 1024) },
      });
      oversizedReq.formData = formDataSpy;

      const res = await handler(oversizedReq);
      expect(res.status).toBe(413);
      expect(formDataSpy).not.toHaveBeenCalled();
    }
  }, 15_000);

  it("signs immutable CDN Cache-Control and routes config/subscriptions cleanly", async () => {
    expect(PUBLIC_IMMUTABLE_CACHE_CONTROL).toBe("public, max-age=31536000, immutable");
    expect(routes.api.cronExpiry).toBe("/api/cron/expire-orders");
    const { appConfig } = await import("@/config/app");
    expect(appConfig.flags.enableSubscriptions).toBe(true);
  });

  it("records non-PII admin.kyc_documents.viewed audit_logs entries when KYC previews are minted", async () => {
    const fromInsertMock = vi.fn().mockReturnValue({
      select: () => ({
        single: async () => ({ data: { id: "log-1" }, error: null }),
      }),
    });
    const auditClient = {
      from: vi.fn().mockImplementation((table: string) => {
        expect(table).toBe("audit_logs");
        return { insert: fromInsertMock };
      }),
    };

    const { recordKycDocumentAccessAudit } = await import("@/server/domains/operations/kyc-audit");
    await recordKycDocumentAccessAudit({
      actorId: "admin-123",
      entityType: "chef_verification_requests",
      targets: [
        { entityId: "req-1", slots: ["identity_proof", "fssai_certificate"] },
        { entityId: "req-empty", slots: [] },
      ],
      auditClient: auditClient as never,
    });

    expect(fromInsertMock).toHaveBeenCalledTimes(1);
    expect(fromInsertMock).toHaveBeenCalledWith({
      actor_id: "admin-123",
      actor_role: "admin",
      action: "admin.kyc_documents.viewed",
      entity_type: "chef_verification_requests",
      entity_id: "req-1",
      metadata: {
        documentSlots: ["identity_proof", "fssai_certificate"],
        documentCount: 2,
      },
    });
  });
});
