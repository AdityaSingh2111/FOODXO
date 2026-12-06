// tests/unit/partner-onboarding-security.test.ts
// Security unit tests ensuring partner onboarding rejects foreign KYC keys before invoking DB RPCs.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "99999999-9999-4999-8999-999999999999";
const LOCALITY_ID = "22222222-2222-4222-8222-222222222222";

describe("Partner Onboarding KYC Ownership & Key Validation", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("blocks foreign kyc/ object keys with FORBIDDEN before upsertAndSubmitChefApplicationRpc", async () => {
    const rpcSpy = vi.fn();
    vi.doMock("@/server/auth/authorize", () => ({
      authorize: vi.fn().mockResolvedValue({ userId: USER_ID, roles: ["customer"], aal: "aal1" }),
    }));
    vi.doMock("@/server/data/repositories", () => ({
      getChefApplicationByUserId: vi.fn(),
      getOwnedKitchenSummaryByUserId: vi.fn(),
      upsertAndSubmitChefApplicationRpc: rpcSpy,
    }));

    const { submitCurrentUserChefApplication } =
      await import("@/server/domains/kitchens/partner-onboarding.service");

    await expect(
      submitCurrentUserChefApplication(
        {
          kitchenName: "Sunita Rasoi",
          localityId: LOCALITY_ID,
          addressLine: "42 Park Lane",
          latitude: 28.61,
          longitude: 77.2,
          deliveryRadiusKm: 5,
          fssaiNumber: "13326011000421",
          cuisineSummary: "Home tiffins",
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
          kycDocKeys: {
            fssaiCertKey: `kyc/${OTHER_USER_ID}/fssai_certificate/stolen.pdf`,
            govIdKey: `kyc/${USER_ID}/identity_proof/id.jpg`,
          },
          submit: true,
        },
        {} as never
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect(rpcSpy).not.toHaveBeenCalled();
  });
});
