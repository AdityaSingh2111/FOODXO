// src/lib/validation/partner.schema.ts
// Shared Zod validation schemas for self-serve chef partner onboarding, guidelines, KYC uploads, and batch prep delivery.
import { z } from "zod";

import { validateFssaiStructure } from "@/lib/domain/fssai";
import {
  chefDobSchema,
  chefGenderSchema,
  chefLegalNameSchema,
  chefPrivatePhoneSchema,
} from "@/lib/validation/chef-profile.schema";

export const CHEF_APPLICATION_STATUSES = [
  "draft",
  "submitted",
  "changes_requested",
  "approved",
  "rejected",
] as const;

export const GUIDELINES_KEYS = [
  "kitchenHygiene",
  "fssaiCompliance",
  "leakProofPackaging",
  "slotReadiness",
  "freshCookedOnly",
] as const;

export const PARTNER_KYC_SLOTS = ["fssai_certificate", "identity_proof", "kitchen_photo"] as const;
export const KYC_UPLOAD_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export type ChefApplicationStatus = (typeof CHEF_APPLICATION_STATUSES)[number];
export type GuidelinesChecklistKey = (typeof GUIDELINES_KEYS)[number];
export type PartnerKycSlot = (typeof PARTNER_KYC_SLOTS)[number];
export type KycUploadMimeType = (typeof KYC_UPLOAD_MIME_TYPES)[number];

const KYC_MIME_ALIASES: Readonly<Record<string, KycUploadMimeType>> = {
  "image/jpeg": "image/jpeg",
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/png": "image/png",
  "image/x-png": "image/png",
  "image/webp": "image/webp",
  "application/pdf": "application/pdf",
  "application/x-pdf": "application/pdf",
};

const KYC_EXTENSION_MIMES: Readonly<Record<string, KycUploadMimeType>> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

/**
 * Normalizes mobile camera / browser MIME variants (`image/jpg`, `image/pjpeg`, parameterized
 * types, or empty MIME with a known file extension) into a canonical KYC upload MIME type.
 */
export function normalizeKycContentType(
  rawMime: string,
  fileName?: string
): KycUploadMimeType | null {
  const baseMime = rawMime.split(";")[0]?.trim().toLowerCase() ?? "";
  const direct = KYC_MIME_ALIASES[baseMime];
  if (direct) return direct;

  if (!baseMime && fileName) {
    const dotIndex = fileName.lastIndexOf(".");
    if (dotIndex >= 0) {
      const ext = fileName.slice(dotIndex).trim().toLowerCase();
      return KYC_EXTENSION_MIMES[ext] ?? null;
    }
  }
  return null;
}

export const guidelinesChecklistSchema = z.object({
  kitchenHygiene: z.boolean(),
  fssaiCompliance: z.boolean(),
  leakProofPackaging: z.boolean(),
  slotReadiness: z.boolean(),
  freshCookedOnly: z.boolean(),
});

export type GuidelinesChecklist = z.infer<typeof guidelinesChecklistSchema>;

const PARTNER_KYC_OBJECT_KEY_REGEX =
  /^kyc\/[a-zA-Z0-9_-]{8,128}\/(?:fssai_certificate|identity_proof|fssai_cert|gov_id|kitchen_photo)\/[\w.-]{1,160}$/;

const partnerKycObjectKeySchema = z
  .string()
  .trim()
  .regex(PARTNER_KYC_OBJECT_KEY_REGEX, "Invalid private KYC document key format.")
  .refine((val) => !val.includes(".."), "Invalid private KYC document key.");

export const kycDocKeysSchema = z.object({
  fssaiCertKey: partnerKycObjectKeySchema.optional(),
  govIdKey: partnerKycObjectKeySchema.optional(),
  kitchenPhotoKey: partnerKycObjectKeySchema.optional(),
  publishKitchenPhoto: z.boolean().optional(),
});

export type KycDocKeys = z.infer<typeof kycDocKeysSchema>;

export const kitchenCoverUrlSchema = z
  .string()
  .trim()
  .max(500, "Kitchen photo URL is too long.")
  .refine(
    (value) => {
      if (!value.startsWith("https://") || value.toLowerCase().includes("/kyc/")) {
        return false;
      }
      try {
        const parsed = new URL(value);
        return (
          parsed.protocol === "https:" &&
          !parsed.username &&
          !parsed.password &&
          !parsed.pathname.includes("//") &&
          !parsed.pathname.toLowerCase().includes("/kyc/")
        );
      } catch {
        return false;
      }
    },
    { message: "Kitchen cover image must be a valid public HTTPS URL." }
  );

export const chefApplicationSchema = z
  .object({
    kitchenName: z.string().trim().min(2, "Kitchen name must be at least 2 characters.").max(100),
    localityId: z.string().uuid("Select a valid service locality."),
    addressLine: z.string().trim().min(5, "Enter your complete street address.").max(240),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    deliveryRadiusKm: z.number().min(1).max(25),
    fssaiNumber: z
      .string()
      .trim()
      .superRefine((val, ctx) => {
        const res = validateFssaiStructure(val);
        if (!res.valid) {
          ctx.addIssue({
            code: "custom",
            message: res.reason ?? "Enter a valid 14-digit FSSAI registration number.",
          });
        }
      }),
    cuisineSummary: z.string().trim().min(5, "Describe your menu specialty.").max(400),
    isPureVeg: z.boolean().default(false),
    legalFullName: chefLegalNameSchema,
    gender: chefGenderSchema,
    dateOfBirth: chefDobSchema,
    privatePhone: chefPrivatePhoneSchema,
    guidelinesChecklist: guidelinesChecklistSchema,
    kycDocKeys: kycDocKeysSchema.default({}),
    submit: z.boolean().default(true),
  })
  .superRefine((val, ctx) => {
    if (!val.submit) return;
    for (const key of GUIDELINES_KEYS) {
      if (!val.guidelinesChecklist[key]) {
        ctx.addIssue({
          code: "custom",
          path: ["guidelinesChecklist", key],
          message:
            "All hygiene, FSSAI, and packaging guidelines must be accepted before submitting.",
        });
      }
    }
    if (!val.kycDocKeys.fssaiCertKey) {
      ctx.addIssue({
        code: "custom",
        path: ["kycDocKeys", "fssaiCertKey"],
        message: "Upload your FSSAI registration certificate before submitting.",
      });
    }
    if (!val.kycDocKeys.govIdKey) {
      ctx.addIssue({
        code: "custom",
        path: ["kycDocKeys", "govIdKey"],
        message: "Upload your government photo ID before submitting.",
      });
    }
  });

export type ChefApplicationInput = z.infer<typeof chefApplicationSchema>;

export const partnerKycUploadRequestSchema = z.object({
  documentType: z.enum(PARTNER_KYC_SLOTS),
  contentType: z
    .string()
    .transform((value) => normalizeKycContentType(value) ?? value.trim().toLowerCase())
    .pipe(z.enum(KYC_UPLOAD_MIME_TYPES)),
  fileSizeBytes: z
    .number()
    .int()
    .positive()
    .max(10 * 1024 * 1024),
});

export type PartnerKycUploadRequestInput = z.infer<typeof partnerKycUploadRequestSchema>;

export const reviewChefApplicationSchema = z.discriminatedUnion("decision", [
  z.object({
    applicationId: z.string().uuid("Invalid application identifier."),
    decision: z.literal("approved"),
    note: z.string().trim().max(500).optional(),
    grantVerifiedBadge: z.boolean().default(false),
    fssaiVerified: z.boolean().default(false),
  }),
  z.object({
    applicationId: z.string().uuid("Invalid application identifier."),
    decision: z.enum(["changes_requested", "rejected"]),
    note: z.string().trim().min(3, "Enter a feedback note of at least 3 characters.").max(500),
    grantVerifiedBadge: z.boolean().default(false),
    fssaiVerified: z.boolean().default(false),
  }),
]);

export type ReviewChefApplicationInput = z.infer<typeof reviewChefApplicationSchema>;

export const markMealDeliveredSchema = z.object({
  mealDayId: z.string().uuid("Invalid scheduled meal identifier."),
});

export type MarkMealDeliveredInput = z.infer<typeof markMealDeliveredSchema>;
