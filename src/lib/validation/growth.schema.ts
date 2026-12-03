// src/lib/validation/growth.schema.ts
// Shared Zod validation contracts for verified buyer reviews, promo codes, referrals, and persistent carts.
import { z } from "zod";

import { uuidSchema } from "@/lib/validation/common.schema";

export const KITCHEN_REVIEW_TAGS = [
  "Home-style Taste",
  "On-Time",
  "Clean Packaging",
  "Generous Portion",
  "Fresh & Hot",
] as const;

export const submitKitchenReviewSchema = z.object({
  orderId: uuidSchema,
  rating: z.number().int().min(1, "Select 1 to 5 stars.").max(5, "Maximum rating is 5 stars."),
  tags: z.array(z.enum(KITCHEN_REVIEW_TAGS)).max(5).default([]),
  comment: z
    .string()
    .trim()
    .max(600, "Review comment must be 600 characters or fewer.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
});

export const replyKitchenReviewSchema = z.object({
  reviewId: uuidSchema,
  reply: z
    .string()
    .trim()
    .min(2, "Reply must be at least 2 characters.")
    .max(400, "Reply cannot exceed 400 characters."),
});

export const moderateKitchenReviewSchema = z.object({
  reviewId: uuidSchema,
  isHidden: z.boolean(),
});

export const toggleFavoriteKitchenSchema = z.object({
  kitchenId: uuidSchema,
});

export const promoCodeStringSchema = z
  .string()
  .trim()
  .transform((val) => val.toUpperCase())
  .refine((val) => /^[A-Z0-9_-]{3,32}$/.test(val), {
    message: "Code must be 3–32 uppercase letters, digits, underscores, or hyphens.",
  });

export const promoDiscountTypes = ["flat_paise", "percent_bps"] as const;

export const previewPromoSchema = z.object({
  code: promoCodeStringSchema,
  kitchenId: uuidSchema,
  subtotalPaise: z.number().int().positive(),
  addressId: uuidSchema.optional(),
});

export const createAdminPromoSchema = z
  .object({
    code: promoCodeStringSchema,
    title: z.string().trim().min(2).max(120),
    description: z.string().trim().max(240).optional(),
    discountType: z.enum(promoDiscountTypes),
    discountValue: z.number().int().positive().max(1_000_000),
    maxDiscountPaise: z.number().int().positive().max(1_000_000).nullable().optional(),
    minOrderPaise: z.number().int().min(0).max(1_000_000).default(0),
    firstOrderOnly: z.boolean().default(false),
    maxTotalRedemptions: z.number().int().positive().nullable().optional(),
    maxPerUser: z.number().int().min(1).max(100).default(1),
    endsAt: z.string().datetime().nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.discountType === "percent_bps" && val.discountValue > 9000) {
      ctx.addIssue({
        code: "custom",
        path: ["discountValue"],
        message: "Percentage discount cannot exceed 90% (9000 bps).",
      });
    }
  });

export const toggleAdminPromoSchema = z.object({
  promoId: uuidSchema,
  isActive: z.boolean(),
});

export const claimReferralCodeSchema = z.object({
  referralCode: promoCodeStringSchema,
});

export const cartDraftItemSchema = z.object({
  menuScheduleItemId: uuidSchema,
  name: z.string().trim().min(1).max(120),
  unitPricePaise: z.number().int().positive(),
  dietaryType: z.enum(["veg", "egg", "non_veg"]),
  maxAllowed: z.number().int().min(1).max(50),
  quantity: z.number().int().min(1).max(50),
  scheduleId: uuidSchema.optional(),
  kitchenName: z.string().trim().max(120).optional(),
  kitchenSlug: z.string().trim().max(80).optional(),
});

export const saveCartDraftSchema = z.object({
  kitchenId: uuidSchema.nullable(),
  kitchenName: z.string().trim().max(120).nullable().optional(),
  kitchenSlug: z.string().trim().max(80).nullable().optional(),
  scheduleId: uuidSchema.nullable().optional(),
  mealSlot: z.enum(["breakfast", "lunch", "snacks", "dinner"]).nullable().optional(),
  serviceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  items: z.array(cartDraftItemSchema).max(40),
  promoCode: promoCodeStringSchema.nullable().optional(),
});

export type SubmitKitchenReviewInput = z.infer<typeof submitKitchenReviewSchema>;
export type CreateAdminPromoInput = z.infer<typeof createAdminPromoSchema>;
export type SaveCartDraftInput = z.infer<typeof saveCartDraftSchema>;
