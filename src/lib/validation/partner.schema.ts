// src/lib/validation/partner.schema.ts
// Shared Zod validation schemas for self-serve chef partner onboarding, guidelines, KYC uploads, and batch prep delivery.
import { z } from "zod";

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

export type ChefApplicationStatus = (typeof CHEF_APPLICATION_STATUSES)[number];
export type GuidelinesChecklistKey = (typeof GUIDELINES_KEYS)[number];
export type PartnerKycSlot = (typeof PARTNER_KYC_SLOTS)[number];

export const guidelinesChecklistSchema = z.object({
  kitchenHygiene: z.boolean(),
  fssaiCompliance: z.boolean(),
  leakProofPackaging: z.boolean(),
  slotReadiness: z.boolean(),
  freshCookedOnly: z.boolean(),
});

export type GuidelinesChecklist = z.infer<typeof guidelinesChecklistSchema>;

export const kycDocKeysSchema = z.object({
  fssaiCertKey: z.string().trim().min(3).max(500).optional(),
  govIdKey: z.string().trim().min(3).max(500).optional(),
  kitchenPhotoKey: z.string().trim().min(3).max(500).optional(),
});

export type KycDocKeys = z.infer<typeof kycDocKeysSchema>;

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
      .regex(/^\d{14}$/, "Enter a valid 14-digit FSSAI registration number."),
    cuisineSummary: z.string().trim().min(5, "Describe your menu specialty.").max(400),
    isPureVeg: z.boolean().default(false),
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
  });

export type ChefApplicationInput = z.infer<typeof chefApplicationSchema>;

export const partnerKycUploadRequestSchema = z.object({
  documentType: z.enum(PARTNER_KYC_SLOTS),
  contentType: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"])),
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
  }),
  z.object({
    applicationId: z.string().uuid("Invalid application identifier."),
    decision: z.enum(["changes_requested", "rejected"]),
    note: z.string().trim().min(3, "Enter a feedback note of at least 3 characters.").max(500),
  }),
]);

export type ReviewChefApplicationInput = z.infer<typeof reviewChefApplicationSchema>;

export const markMealDeliveredSchema = z.object({
  mealDayId: z.string().uuid("Invalid scheduled meal identifier."),
});

export type MarkMealDeliveredInput = z.infer<typeof markMealDeliveredSchema>;
