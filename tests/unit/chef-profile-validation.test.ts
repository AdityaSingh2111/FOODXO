// tests/unit/chef-profile-validation.test.ts
// Unit tests for DOB 18+ & phone normalization and strict PII isolation in public discovery mappers.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { validateFssaiStructure } from "@/lib/domain/fssai";
import {
  chefApplicationSchema,
  chefDobSchema,
  chefPrivatePhoneSchema,
  getChefDobBounds,
  kycDocKeysSchema,
} from "@/lib/validation";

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

  it("validates 14-digit FSSAI structure, rejects fake patterns, and requires KYC keys on submit", () => {
    expect(validateFssaiStructure("13326011000421").valid).toBe(true);
    expect(validateFssaiStructure("10022011000421").valid).toBe(true);
    expect(validateFssaiStructure("21524001000999").valid).toBe(true);
    for (const fake of [
      "00000000000000",
      "11111111111111",
      "33326011000421",
      "20026011000421",
      "14926011000421",
      "13399011000421",
      "13302011000421",
      "13326011000000",
    ]) {
      expect(validateFssaiStructure(fake).valid).toBe(false);
    }

    expect(
      kycDocKeysSchema.safeParse({ fssaiCertKey: "kyc/user_123456/fssai_certificate/a.pdf" })
        .success
    ).toBe(true);
    expect(
      kycDocKeysSchema.safeParse({ fssaiCertKey: "kyc/short/fssai_certificate/a.pdf" }).success
    ).toBe(false);
    expect(
      kycDocKeysSchema.safeParse({ fssaiCertKey: "kyc/user_123456/bad_slot/a.pdf" }).success
    ).toBe(false);
    expect(
      kycDocKeysSchema.safeParse({ fssaiCertKey: "kyc/user_123456/fssai_cert/..a.pdf" }).success
    ).toBe(false);

    const baseApp = {
      kitchenName: "Sunita Rasoi",
      localityId: KITCHEN_ID,
      addressLine: "42 Park Lane",
      latitude: 28.61,
      longitude: 77.2,
      deliveryRadiusKm: 5,
      fssaiNumber: "13326011000421",
      cuisineSummary: "Home tiffins and dal",
      isPureVeg: true,
      legalFullName: "Sunita Devi",
      gender: "female",
      dateOfBirth: "1988-04-12",
      privatePhone: "9876543210",
      guidelinesChecklist: {
        kitchenHygiene: true,
        fssaiCompliance: true,
        leakProofPackaging: true,
        slotReadiness: true,
        freshCookedOnly: true,
      },
      kycDocKeys: {},
    };
    expect(chefApplicationSchema.safeParse({ ...baseApp, submit: false }).success).toBe(true);
    expect(chefApplicationSchema.safeParse({ ...baseApp, submit: true }).success).toBe(false);
    expect(
      chefApplicationSchema.safeParse({
        ...baseApp,
        kycDocKeys: {
          fssaiCertKey: "kyc/user_123456/fssai_certificate/fssai.pdf",
          govIdKey: "kyc/user_123456/identity_proof/id.jpg",
        },
        submit: true,
      }).success
    ).toBe(true);
  });
});
