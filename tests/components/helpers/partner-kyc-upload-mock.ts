// tests/components/helpers/partner-kyc-upload-mock.ts
// Shared JSDOM upload helpers for Partner onboarding wizard component tests.
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

/** Stubs global `fetch` for `/api/partner/kyc-upload` + `URL.createObjectURL` and uploads mandatory KYC files. */
export async function attachPartnerWizardKycDocs(userTag: string): Promise<() => void> {
  const createUrlSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue(`blob:kyc-${userTag}`);
  const revokeUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const slot = (init?.body as FormData | undefined)?.get("documentType");
      const key =
        slot === "identity_proof"
          ? `kyc/${userTag}/identity_proof/gov-id.jpg`
          : `kyc/${userTag}/fssai_certificate/fssai.pdf`;
      return new Response(JSON.stringify({ ok: true, objectKey: key }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    })
  );

  fireEvent.change(document.getElementById("kyc-upload-fssai_certificate") as HTMLInputElement, {
    target: { files: [new File(["%PDF-1.7"], "fssai.pdf", { type: "application/pdf" })] },
  });
  fireEvent.change(document.getElementById("kyc-upload-identity_proof") as HTMLInputElement, {
    target: { files: [new File(["jpgdata"], "gov-id.jpg", { type: "image/jpeg" })] },
  });
  await waitFor(() => {
    if (screen.getAllByText("Uploaded").length < 2) {
      throw new Error("Waiting for KYC uploads");
    }
  });

  return () => {
    createUrlSpy.mockRestore();
    revokeUrlSpy.mockRestore();
    vi.unstubAllGlobals();
  };
}

export const DEMO_LOCALITIES = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Central Sector Demo",
    city: "New Delhi",
    slug: "central-sector-demo",
  },
] as const;

const emptySlot = (slot: "breakfast" | "lunch" | "dinner") => ({
  slot,
  kpis: { totalToCook: 0, tiffinSubscribers: 0, singlePreOrders: 0, skippedToday: 0 },
  aggregatedItems: [],
  subscriberMeals: [],
  singleOrders: [],
});

const makeSubMeal = (
  mealDayId: string,
  subscriptionNumber: string,
  status: "scheduled" | "skipped"
) => ({
  mealDayId,
  subscriptionNumber,
  planName: "Weekly 6-Meal Lunch Tiffin",
  dietaryType: "veg",
  mealSlot: "lunch",
  status,
  customerName: "Aarav Customer",
  areaLabel: "Home — 12B Enclave (110016)",
  canMarkDelivered: status === "scheduled",
});

export const SAMPLE_PREP_FIXTURE = {
  kitchenName: "Tiffin Ghar Kitchen",
  serviceDate: "2026-11-30",
  todayIst: "2026-11-30",
  tomorrowIst: "2026-12-01",
  breakfast: emptySlot("breakfast"),
  lunch: {
    slot: "lunch" as const,
    kpis: { totalToCook: 3, tiffinSubscribers: 2, singlePreOrders: 1, skippedToday: 1 },
    aggregatedItems: [
      {
        key: "tiffin:weekly",
        kind: "tiffin" as const,
        label: "Weekly 6-Meal Lunch Tiffin",
        quantity: 2,
      },
    ],
    subscriberMeals: [
      makeSubMeal("meal-1", "SUB-DEMO-TODAY-001", "scheduled"),
      makeSubMeal("meal-2", "SUB-DEMO-TODAY-SKIP-001", "skipped"),
    ],
    singleOrders: [],
  },
  dinner: emptySlot("dinner"),
};
