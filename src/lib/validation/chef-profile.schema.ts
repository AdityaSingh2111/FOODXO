// src/lib/validation/chef-profile.schema.ts
// Shared Zod validation schemas for private chef identity details, 18+ DOB bounds, and verification updates.
import { z } from "zod";

import {
  indianPhoneSchema,
  istDateSchema,
  normalizeIndianPhone,
  uuidSchema,
} from "@/lib/validation/common.schema";

export const CHEF_GENDERS = ["female", "male", "other", "prefer_not_to_say"] as const;
export type ChefGender = (typeof CHEF_GENDERS)[number];

export const CHEF_GENDER_LABELS: Readonly<Record<ChefGender, string>> = {
  female: "Female",
  male: "Male",
  other: "Other",
  prefer_not_to_say: "Prefer not to say",
};

export const CHEF_VERIFICATION_STATUSES = ["pending", "approved", "rejected"] as const;
export type ChefVerificationStatus = (typeof CHEF_VERIFICATION_STATUSES)[number];

function shiftIstCalendarYears(yearsAgo: number, now: Date = new Date()): string {
  const ist = new Date(now.getTime() + 5.5 * 3600 * 1000);
  const targetYear = ist.getUTCFullYear() - yearsAgo;
  const month = ist.getUTCMonth() + 1;
  let day = ist.getUTCDate();
  const isLeap = (targetYear % 4 === 0 && targetYear % 100 !== 0) || targetYear % 400 === 0;
  if (month === 2 && day === 29 && !isLeap) {
    day = 28;
  }
  return `${String(targetYear).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Returns IST `min` (100 years ago) and `max` (18 years ago) ISO date bounds for chef DOB inputs.
 */
export function getChefDobBounds(now: Date = new Date()): {
  readonly minDobIso: string;
  readonly maxDobIso: string;
} {
  return {
    minDobIso: shiftIstCalendarYears(100, now),
    maxDobIso: shiftIstCalendarYears(18, now),
  };
}

/** Validates chef gender selection against the approved enum values. */
export const chefGenderSchema = z.enum(CHEF_GENDERS, {
  error: "Select a gender option.",
});

/** Validates legal full name (2–120 chars, trimmed) matching government photo ID. */
export const chefLegalNameSchema = z
  .string()
  .trim()
  .min(2, "Full legal name must be at least 2 characters.")
  .max(120, "Full legal name cannot exceed 120 characters.");

/** Validates a YYYY-MM-DD date of birth confirming the chef is between 18 and 100 years old in IST. */
export const chefDobSchema = istDateSchema.superRefine((value, ctx) => {
  const { minDobIso, maxDobIso } = getChefDobBounds();
  if (value > maxDobIso) {
    ctx.addIssue({
      code: "custom",
      message: "You must be at least 18 years old to register as a home chef.",
    });
  } else if (value < minDobIso) {
    ctx.addIssue({
      code: "custom",
      message: "Enter a valid date of birth (maximum age 100 years).",
    });
  }
});

/** Normalizes Indian mobile numbers (10 digits, optional 0 or +91 prefix) into `+91XXXXXXXXXX`. */
export const chefPrivatePhoneSchema = z
  .string()
  .transform((value) => normalizeIndianPhone(value))
  .pipe(indianPhoneSchema);

/** Validates private R2 KYC object keys scoped under `kyc/` without traversal segments. */
export const kycObjectKeySchema = z
  .string()
  .trim()
  .min(3, "Invalid document reference.")
  .max(500, "Document key is too long.")
  .refine(
    (value) =>
      value.startsWith("kyc/") &&
      !value.includes("..") &&
      !value.includes("//") &&
      !value.includes("\\"),
    { message: "Document must reference a valid private KYC object key." }
  );

/** Partial update payload submitted by an approved chef for mandatory Admin re-approval. */
export const chefVerificationRequestInputSchema = z
  .object({
    legalFullName: chefLegalNameSchema.optional(),
    gender: chefGenderSchema.optional(),
    dateOfBirth: chefDobSchema.optional(),
    privatePhone: chefPrivatePhoneSchema.optional(),
    kycDocKey: kycObjectKeySchema.optional(),
    fssaiDocKey: kycObjectKeySchema.optional(),
    kitchenPhotoKey: kycObjectKeySchema.optional(),
    publishKitchenPhoto: z.boolean().default(true),
  })
  .superRefine((val, ctx) => {
    const hasUpdate = Boolean(
      val.legalFullName !== undefined ||
      val.gender !== undefined ||
      val.dateOfBirth !== undefined ||
      val.privatePhone !== undefined ||
      val.kycDocKey !== undefined ||
      val.fssaiDocKey !== undefined ||
      val.kitchenPhotoKey !== undefined
    );
    if (!hasUpdate) {
      ctx.addIssue({
        code: "custom",
        message: "Provide at least one updated personal detail, document, or kitchen photo.",
      });
    }
  });

export type ChefVerificationRequestInput = z.infer<typeof chefVerificationRequestInputSchema>;

/** `aal2` Admin decision schema for approving or rejecting staged chef verification requests. */
export const adminVerificationDecisionSchema = z.discriminatedUnion("decision", [
  z.object({
    requestId: uuidSchema,
    decision: z.literal("approved"),
    grantVerifiedBadge: z.boolean().default(false),
    fssaiVerified: z.boolean().default(false),
    approveKitchenPhoto: z.boolean().default(false),
    adminNotes: z.string().trim().max(500).optional(),
  }),
  z.object({
    requestId: uuidSchema,
    decision: z.literal("rejected"),
    grantVerifiedBadge: z.boolean().default(false),
    fssaiVerified: z.boolean().default(false),
    approveKitchenPhoto: z.boolean().default(false),
    adminNotes: z
      .string()
      .trim()
      .min(3, "Enter a clear rejection note of at least 3 characters.")
      .max(500),
  }),
]);

export type AdminVerificationDecisionInput = z.infer<typeof adminVerificationDecisionSchema>;
