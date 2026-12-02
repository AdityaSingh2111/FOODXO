// tests/unit/chef-profile-validation.test.ts
// Unit tests for DOB 18+ & phone normalization and strict PII isolation in public discovery mappers.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { chefDobSchema, chefPrivatePhoneSchema, getChefDobBounds } from "@/lib/validation";

const KITCHEN_ID = "22222222-2222-4222-8222-222222222222";
const FORBIDDEN_PII_KEYS = [
  "legalFullName",
  "legal_full_name",
  "gender",
  "dateOfBirth",
  "date_of_birth",
  "privatePhone",
  "private_phone",
  "kycDocKey",
  "kyc_doc_key",
  "fssaiDocKey",
  "fssai_doc_key",
] as const;

describe("Chef Private PII Validation & Public Isolation", () => {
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

  it("enforces 18+ to 100 age bounds for DOB and normalizes Indian mobile numbers", () => {
    const { minDobIso, maxDobIso } = getChefDobBounds();
    expect(chefDobSchema.safeParse(maxDobIso).success).toBe(true);
    expect(chefDobSchema.safeParse(minDobIso).success).toBe(true);

    const tooYoungYear = Number(maxDobIso.slice(0, 4)) + 1;
    expect(chefDobSchema.safeParse(`${tooYoungYear}-01-15`).success).toBe(false);
    expect(chefDobSchema.safeParse("1900-01-01").success).toBe(false);
    expect(chefDobSchema.safeParse("2000-02-30").success).toBe(false);

    expect(chefPrivatePhoneSchema.parse("9876543210")).toBe("+919876543210");
    expect(chefPrivatePhoneSchema.parse("098765 43210")).toBe("+919876543210");
    expect(chefPrivatePhoneSchema.parse("+91 98765-43210")).toBe("+919876543210");
    expect(chefPrivatePhoneSchema.safeParse("5876543210").success).toBe(false);
    expect(chefPrivatePhoneSchema.safeParse("98765").success).toBe(false);
  });

  it("propagates isVerifiedChef in public discovery mappers while never leaking private PII fields", async () => {
    const { batchLoadKitchenDiscoveryEnrichments } =
      await import("@/server/data/repositories/catalog-discovery.repo");

    const client = {
      from: (table: string) => {
        if (table === "kitchens") {
          return {
            select: () => ({
              in: async () => ({
                data: [
                  {
                    id: KITCHEN_ID,
                    is_pure_veg: true,
                    is_verified_chef: true,
                    cover_image_url: "https://cdn.test/cover.jpg",
                    legal_full_name: "Injected Leak",
                    private_phone: "+919876543210",
                    date_of_birth: "1990-01-01",
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === "menu_items") {
          return {
            select: () => ({ in: () => ({ eq: async () => ({ data: [], error: null }) }) }),
          };
        }
        return {
          select: () => ({
            in: () => ({
              eq: () => ({ order: async () => ({ data: [], error: null }) }),
            }),
          }),
        };
      },
    };

    const map = await batchLoadKitchenDiscoveryEnrichments(client as never, [KITCHEN_ID]);
    const entry = map.get(KITCHEN_ID);
    expect(entry?.isVerifiedChef).toBe(true);
    for (const key of FORBIDDEN_PII_KEYS) {
      expect(Object.prototype.hasOwnProperty.call(entry, key)).toBe(false);
    }
  });
});
