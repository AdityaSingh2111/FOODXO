// src/features/partner/types.ts
// Client-safe onboarding types, status metadata, and shared Hygiene, FSSAI & Packaging Guidelines copy.
import type {
  ChefApplicationStatus,
  ChefGender,
  GuidelinesChecklist,
  GuidelinesChecklistKey,
  KycDocKeys,
  PartnerKycSlot,
} from "@/lib/validation";

export interface PartnerLocalityOption {
  readonly id: string;
  readonly name: string;
  readonly city: string;
  readonly slug: string;
}

export interface ChefApplicationView {
  readonly id: string;
  readonly kitchenName: string;
  readonly localityId: string;
  readonly localityName: string | null;
  readonly addressLine: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly deliveryRadiusKm: number;
  readonly fssaiNumber: string;
  readonly cuisineSummary: string;
  readonly isPureVeg: boolean;
  readonly legalFullName?: string | null | undefined;
  readonly gender?: ChefGender | null | undefined;
  readonly dateOfBirth?: string | null | undefined;
  readonly privatePhone?: string | null | undefined;
  readonly guidelinesChecklist: GuidelinesChecklist;
  readonly kycDocKeys: KycDocKeys;
  readonly status: ChefApplicationStatus;
  readonly adminNote: string | null;
  readonly createdKitchenId: string | null;
  readonly updatedAt: string;
}

export const PARTNER_GUIDELINES: ReadonlyArray<{
  readonly key: GuidelinesChecklistKey;
  readonly title: string;
  readonly description: string;
}> = [
  {
    key: "kitchenHygiene",
    title: "Clean home kitchen hygiene",
    description:
      "Dedicated sanitized prep counters, covered ingredients, clean potable cooking water, and tidy attire.",
  },
  {
    key: "fssaiCompliance",
    title: "Valid 14-digit FSSAI registration",
    description:
      "Active FSSAI Basic Registration or License tied to your kitchen address and kept up to date.",
  },
  {
    key: "leakProofPackaging",
    title: "Food-grade leak-proof tiffin containers",
    description:
      "Spill-proof food-grade containers sealed cleanly for gravies, rotis, and rice with clear slot labels.",
  },
  {
    key: "slotReadiness",
    title: "On-time daily slot dispatch readiness",
    description:
      "Breakfast tiffins packed before 07:30 AM, Lunch before 11:30 AM, and Dinner before 07:00 PM IST.",
  },
  {
    key: "freshCookedOnly",
    title: "Freshly cooked batches only (zero reheats)",
    description:
      "Every portion and tiffin is cooked fresh to match your confirmed Daily Batch Prep Sheet.",
  },
];

export const EMPTY_GUIDELINES_CHECKLIST: GuidelinesChecklist = {
  kitchenHygiene: false,
  fssaiCompliance: false,
  leakProofPackaging: false,
  slotReadiness: false,
  freshCookedOnly: false,
};

export type PartnerKycDocKeyField = "fssaiCertKey" | "govIdKey" | "kitchenPhotoKey";

export const PARTNER_KYC_LABELS: Readonly<
  Record<
    PartnerKycSlot,
    {
      readonly title: string;
      readonly fieldKey: PartnerKycDocKeyField;
      readonly helper: string;
    }
  >
> = {
  fssai_certificate: {
    title: "FSSAI Registration Certificate",
    fieldKey: "fssaiCertKey",
    helper: "PDF, JPEG, PNG, or WebP up to 10 MB.",
  },
  identity_proof: {
    title: "Government Photo ID (Aadhaar / PAN)",
    fieldKey: "govIdKey",
    helper: "Clear front copy for KYC verification.",
  },
  kitchen_photo: {
    title: "Home Kitchen Workspace Photo",
    fieldKey: "kitchenPhotoKey",
    helper: "Clean daylight photo of your cooking and packing counter.",
  },
};

export const APPLICATION_STATUS_META: Readonly<
  Record<
    ChefApplicationStatus,
    {
      readonly label: string;
      readonly variant: "neutral" | "info" | "warning" | "success" | "danger";
    }
  >
> = {
  draft: { label: "Draft saved", variant: "neutral" },
  submitted: { label: "Submitted · Under review", variant: "info" },
  changes_requested: { label: "Changes requested", variant: "warning" },
  approved: { label: "Approved · Kitchen live", variant: "success" },
  rejected: { label: "Application rejected", variant: "danger" },
};
