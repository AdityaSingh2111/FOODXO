// tests/unit/kitchen-cover-photo.test.ts
// Unit tests for kitchen cover photo sanitization, promotion on approval, public HTTPS guardrails, and discovery priority.

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { kitchenCoverUrlSchema } from "@/lib/validation";

const KITCHEN_ID = "11111111-1111-4111-8111-111111111111";
const APP_ID = "22222222-2222-4222-8222-222222222222";
const ADMIN_USER = {
  userId: "33333333-3333-4333-8333-333333333333",
  fullName: "Admin Ops",
  phoneE164: "+919999999999",
  roles: ["admin"] as const,
  aal: "aal2" as const,
};

function stubValidR2Env(withPublicUrl: boolean) {
  vi.stubEnv("R2_ACCOUNT_ID", "1234567890abcdef");
  vi.stubEnv("R2_ACCESS_KEY_ID", "test-access-key-id");
  vi.stubEnv("R2_SECRET_ACCESS_KEY", "test-secret-access-key");
  vi.stubEnv("R2_BUCKET_NAME", "foodxo-uploads");
  vi.stubEnv("R2_PUBLIC_BASE_URL", withPublicUrl ? "https://cdn.foodxo.test" : "");
  vi.stubEnv("NEXT_PUBLIC_R2_PUBLIC_URL", "");
}

describe("Kitchen Cover Photo Promotion & Discovery Priority", () => {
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

  it("enforces HTTPS URLs and blocks private kyc/ paths in kitchenCoverUrlSchema & resolveValidatedPublicCoverUrl", async () => {
    expect(
      kitchenCoverUrlSchema.safeParse("https://cdn.foodxo.test/kitchens/k1/cover/a.jpg").success
    ).toBe(true);
    expect(kitchenCoverUrlSchema.safeParse("http://cdn.foodxo.test/a.jpg").success).toBe(false);
    expect(kitchenCoverUrlSchema.safeParse("https://cdn.foodxo.test/kyc/u1/a.jpg").success).toBe(
      false
    );
    expect(kitchenCoverUrlSchema.safeParse("kitchens/k1/cover/a.jpg").success).toBe(false);

    stubValidR2Env(false);
    const modNoCdn = await import("@/server/adapters/storage/kitchen-cover-storage");
    expect(
      modNoCdn.resolveValidatedPublicCoverUrl(`kitchens/${KITCHEN_ID}/cover/a.jpg`)
    ).toBeNull();

    vi.resetModules();
    stubValidR2Env(true);
    const modWithCdn = await import("@/server/adapters/storage/kitchen-cover-storage");
    expect(
      modWithCdn.resolveValidatedPublicCoverUrl(`kyc/${KITCHEN_ID}/kitchen_photo/a.jpg`)
    ).toBeNull();
    expect(modWithCdn.resolveValidatedPublicCoverUrl(`kitchens/${KITCHEN_ID}/cover/a.jpg`)).toBe(
      `https://cdn.foodxo.test/kitchens/${KITCHEN_ID}/cover/a.jpg`
    );
  });

  it("strips JPEG EXIF metadata via sharp and promotes kyc kitchen photo into kitchens/<id>/cover/ WebP", async () => {
    stubValidR2Env(true);
    const jpegWithExif = new Uint8Array(
      await sharp({
        create: { width: 120, height: 90, channels: 3, background: { r: 210, g: 120, b: 40 } },
      })
        .jpeg({ quality: 82 })
        .withExif({ IFD0: { Make: "PhoneCam", Model: "GPS-Cover" } })
        .toBuffer()
    );
    let uploadedBody: Uint8Array | null = null;
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = String(url);
      if (init?.method === "PUT") {
        uploadedBody = init.body as Uint8Array;
        expect(urlStr).toContain(`/kitchens/${KITCHEN_ID}/cover/`);
        return new Response(null, { status: 200 });
      }
      expect(urlStr).toContain(`/kyc/chef-user-01/kitchen_photo/photo.jpg`);
      return new Response(jpegWithExif, { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { promotePrivateKycPhotoToPublicCover } =
      await import("@/server/adapters/storage/kitchen-cover-storage");

    const publicUrl = await promotePrivateKycPhotoToPublicCover({
      sourceKey: "kyc/chef-user-01/kitchen_photo/photo.jpg",
      kitchenId: KITCHEN_ID,
    });

    expect(publicUrl).toMatch(
      new RegExp(`^https://cdn\\.foodxo\\.test/kitchens/${KITCHEN_ID}/cover/[0-9a-f-]+\\.webp$`)
    );
    expect(uploadedBody).not.toBeNull();
    const outMeta = await sharp(uploadedBody!).metadata();
    expect(outMeta.format).toBe("webp");
    expect(outMeta.exif).toBeUndefined();
  });

  it("promotes kitchen photo on approval when opted in and never blocks approval if storage fails", async () => {
    const promoteMock = vi
      .fn()
      .mockResolvedValue("https://cdn.foodxo.test/kitchens/k1/cover/cover.jpg");
    const updateCoverMock = vi.fn().mockResolvedValue({});
    const getKycMetaMock = vi.fn().mockResolvedValue({
      kitchenPhotoKey: "kyc/chef-user-01/kitchen_photo/photo.jpg",
      publishKitchenPhoto: true,
    });
    const reviewRpcMock = vi.fn().mockResolvedValue({
      application_id: APP_ID,
      status: "approved",
      created_kitchen_id: KITCHEN_ID,
    });

    vi.doMock("@/server/auth/authorize", () => ({
      authorize: vi.fn().mockResolvedValue(ADMIN_USER),
    }));
    vi.doMock("@/server/adapters/storage/kitchen-cover-storage", () => ({
      promotePrivateKycPhotoToPublicCover: promoteMock,
    }));
    vi.doMock("@/server/data/repositories", () => ({
      cancelTiffinSubscriptionAdminRpc: vi.fn(),
      getAdminChefApplicationKycMeta: getKycMetaMock,
      getAdminDailyOpsSummary: vi.fn(),
      getKitchenSlugById: vi.fn().mockResolvedValue("spice-hearth"),
      listAdminCancellableSubscriptionsRepo: vi.fn(),
      listAdminChefApplications: vi.fn(),
      listAdminLocationDemandWaitlist: vi.fn(),
      reviewChefApplicationRpc: reviewRpcMock,
      updateKitchenCoverImageUrl: updateCoverMock,
    }));

    const { reviewPartnerApplication } =
      await import("@/server/domains/operations/admin-ops.service");

    const res = await reviewPartnerApplication(
      { applicationId: APP_ID, decision: "approved" },
      {} as never
    );
    expect(res.status).toBe("approved");
    expect(promoteMock).toHaveBeenCalledWith({
      sourceKey: "kyc/chef-user-01/kitchen_photo/photo.jpg",
      kitchenId: KITCHEN_ID,
    });
    expect(updateCoverMock).toHaveBeenCalledWith(
      expect.anything(),
      KITCHEN_ID,
      "https://cdn.foodxo.test/kitchens/k1/cover/cover.jpg"
    );

    // Opt-out respects checkbox and skips public promotion
    vi.clearAllMocks();
    getKycMetaMock.mockResolvedValueOnce({
      kitchenPhotoKey: "kyc/chef-user-01/kitchen_photo/photo.jpg",
      publishKitchenPhoto: false,
    });
    await reviewPartnerApplication({ applicationId: APP_ID, decision: "approved" }, {} as never);
    expect(promoteMock).not.toHaveBeenCalled();

    // Non-blocking fallback when storage promotion throws
    vi.clearAllMocks();
    getKycMetaMock.mockResolvedValueOnce({
      kitchenPhotoKey: "kyc/chef-user-01/kitchen_photo/photo.jpg",
      publishKitchenPhoto: true,
    });
    promoteMock.mockRejectedValueOnce(new Error("R2 down"));
    const resilient = await reviewPartnerApplication(
      { applicationId: APP_ID, decision: "approved" },
      {} as never
    );
    expect(resilient.created_kitchen_id).toBe(KITCHEN_ID);
  });

  it("prioritizes dish photo first, then kitchen.cover_image_url in batchLoadKitchenDiscoveryEnrichments", async () => {
    const { batchLoadKitchenDiscoveryEnrichments } =
      await import("@/server/data/repositories/catalog-discovery.repo");

    const kDish = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const kCover = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

    const chainedClient = {
      from: (table: string) => {
        if (table === "kitchens") {
          return {
            select: () => ({
              in: async () => ({
                data: [
                  { id: kDish, is_pure_veg: true, cover_image_url: "https://cdn.test/cover-1.jpg" },
                  {
                    id: kCover,
                    is_pure_veg: false,
                    cover_image_url: "https://cdn.test/cover-2.jpg",
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === "menu_items") {
          return {
            select: () => ({
              in: () => ({
                eq: async () => ({
                  data: [
                    {
                      kitchen_id: kDish,
                      name: "Dal Makhani",
                      dietary_type: "veg",
                      photo_url: "https://cdn.test/dish-1.jpg",
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            in: () => ({
              eq: () => ({
                order: async () => ({ data: [], error: null }),
              }),
            }),
          }),
        };
      },
    };

    const result = await batchLoadKitchenDiscoveryEnrichments(chainedClient as never, [
      kDish,
      kCover,
    ]);
    expect(result.get(kDish)?.coverImageUrl).toBe("https://cdn.test/dish-1.jpg");
    expect(result.get(kCover)?.coverImageUrl).toBe("https://cdn.test/cover-2.jpg");
  });
});
