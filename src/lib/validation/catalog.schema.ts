// src/lib/validation/catalog.schema.ts
// Zod schemas for chef dish definitions and IST date-scoped daily menu schedule publication.
import { z } from "zod";

import {
  istDateSchema,
  paiseSchema,
  positivePaiseSchema,
  uuidSchema,
} from "@/lib/validation/common.schema";

import type { MealCategory } from "@/config/defaults";

export const MEAL_CATEGORIES: readonly [MealCategory, ...MealCategory[]] = [
  "breakfast",
  "lunch",
  "snacks",
  "dinner",
];

export const DIETARY_TYPES = ["veg", "egg", "non_veg"] as const;
export type DietaryType = (typeof DIETARY_TYPES)[number];

/**
 * Validation schema for creating or updating a chef's reusable dish entry.
 */
export const menuItemInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Dish name must be at least 2 characters.")
    .max(100, "Dish name cannot exceed 100 characters."),
  description: z
    .string()
    .trim()
    .min(5, "Description must be at least 5 characters.")
    .max(500, "Description cannot exceed 500 characters."),
  portionDescription: z
    .string()
    .trim()
    .min(2, "Portion description must be at least 2 characters.")
    .max(120, "Portion description cannot exceed 120 characters."),
  category: z.enum(MEAL_CATEGORIES),
  dietaryType: z.enum(DIETARY_TYPES),
  allergenTags: z
    .array(z.string().trim().min(1).max(40))
    .max(20, "Cannot attach more than 20 allergen tags."),
  basePricePaise: positivePaiseSchema,
  packagingFeePaise: paiseSchema,
});

export type MenuItemInput = z.infer<typeof menuItemInputSchema>;

/**
 * Individual dish allocation within a published meal schedule.
 */
export const scheduleItemInputSchema = z
  .object({
    menuItemId: uuidSchema,
    totalPortions: z
      .number()
      .int("Total portions must be an integer.")
      .min(1, "Total portions must be at least 1.")
      .max(500, "Total portions cannot exceed 500."),
    maxPerOrder: z
      .number()
      .int("Max per order must be an integer.")
      .min(1, "Max per order must be at least 1.")
      .max(50, "Max per order cannot exceed 50."),
    overridePricePaise: positivePaiseSchema.optional(),
  })
  .refine((item) => item.maxPerOrder <= item.totalPortions, {
    message: "Max per order cannot exceed total portions.",
    path: ["maxPerOrder"],
  });

export type ScheduleItemInput = z.infer<typeof scheduleItemInputSchema>;

/**
 * Validation schema for publishing a date-scoped daily meal schedule with cutoff/window checks.
 */
export const publishScheduleSchema = z
  .object({
    serviceDate: istDateSchema,
    mealSlot: z.enum(MEAL_CATEGORIES),
    orderCutoffAt: z.iso.datetime({ offset: true }),
    deliveryWindowStart: z.iso.datetime({ offset: true }),
    deliveryWindowEnd: z.iso.datetime({ offset: true }),
    items: z.array(scheduleItemInputSchema).min(1, "Schedule must include at least one menu item."),
  })
  .superRefine((value, ctx) => {
    const cutoffMs = Date.parse(value.orderCutoffAt);
    const startMs = Date.parse(value.deliveryWindowStart);
    const endMs = Date.parse(value.deliveryWindowEnd);

    if (cutoffMs > startMs) {
      ctx.addIssue({
        code: "custom",
        path: ["orderCutoffAt"],
        message: "Order cutoff timestamp must be before or equal to delivery window start.",
      });
    }

    if (startMs >= endMs) {
      ctx.addIssue({
        code: "custom",
        path: ["deliveryWindowEnd"],
        message: "Delivery window end must be strictly after delivery window start.",
      });
    }
  });

/** Public dish photograph URL schema enforcing HTTPS or curated local `/images/` paths without `/kyc/`. */
export const dishPhotoUrlSchema = z
  .string()
  .trim()
  .max(500, "Dish photo URL is too long.")
  .refine(
    (value) => {
      const lower = value.toLowerCase();
      if (lower.includes("/kyc/") || lower.startsWith("kyc/") || value.includes("..")) {
        return false;
      }
      if (value.startsWith("/images/")) {
        return !value.includes("//");
      }
      try {
        const parsed = new URL(value);
        return (
          parsed.protocol === "https:" &&
          !parsed.username &&
          !parsed.password &&
          !parsed.pathname.includes("//")
        );
      } catch {
        return false;
      }
    },
    { message: "Dish photo must be a valid public HTTPS URL or curated asset path." }
  );

export type PublishScheduleInput = z.infer<typeof publishScheduleSchema>;
