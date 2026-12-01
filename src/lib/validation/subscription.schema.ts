// src/lib/validation/subscription.schema.ts
// Shared Zod validation schemas for tiffin plan selection, subscription creation,
// 12-digit UPI UTR submission, admin verification, and meal skip/rollover actions.
import { z } from "zod";

import { idempotencyKeySchema } from "@/lib/validation/common.schema";

export const TIFFIN_PLAN_TYPES = ["trial_3d", "weekly_6d", "monthly_24d"] as const;
export const TIFFIN_MEAL_SLOTS = ["breakfast", "lunch", "dinner"] as const;
export const TIFFIN_SERVICE_DAYS = ["everyday", "weekdays_6d"] as const;
export const TIFFIN_DIETARY_TYPES = ["veg", "egg", "non_veg"] as const;
export const WEEKDAY_MENU_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export const TIFFIN_SUBSCRIPTION_STATUSES = [
  "awaiting_payment",
  "payment_submitted",
  "active",
  "paused",
  "completed",
  "cancelled",
] as const;
export const SUBSCRIPTION_MEAL_DAY_STATUSES = [
  "scheduled",
  "skipped",
  "delivered",
  "cancelled",
] as const;

export type TiffinPlanType = (typeof TIFFIN_PLAN_TYPES)[number];
export type TiffinMealSlot = (typeof TIFFIN_MEAL_SLOTS)[number];
export type TiffinServiceDays = (typeof TIFFIN_SERVICE_DAYS)[number];
export type TiffinDietaryType = (typeof TIFFIN_DIETARY_TYPES)[number];
export type WeekdayMenuKey = (typeof WEEKDAY_MENU_KEYS)[number];
export type TiffinSubscriptionStatus = (typeof TIFFIN_SUBSCRIPTION_STATUSES)[number];
export type SubscriptionMealDayStatus = (typeof SUBSCRIPTION_MEAL_DAY_STATUSES)[number];

export const weeklyMenuSchema = z.object({
  mon: z.string().trim().min(2).max(240),
  tue: z.string().trim().min(2).max(240),
  wed: z.string().trim().min(2).max(240),
  thu: z.string().trim().min(2).max(240),
  fri: z.string().trim().min(2).max(240),
  sat: z.string().trim().min(2).max(240),
  sun: z.string().trim().min(2).max(240).optional(),
});

export type WeeklyMenu = z.infer<typeof weeklyMenuSchema>;

export const createSubscriptionSchema = z.object({
  planId: z.string().uuid("Select a valid tiffin plan."),
  addressId: z.string().uuid("Select a saved delivery address."),
  startDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Start date must use YYYY-MM-DD format."),
  idempotencyKey: idempotencyKeySchema.optional(),
});

export type CreateSubscriptionInput = z.infer<typeof createSubscriptionSchema>;

export const submitSubscriptionUtrSchema = z.object({
  subscriptionId: z.string().uuid("Invalid subscription identifier."),
  utr: z
    .string()
    .trim()
    .regex(/^\d{12}$/, "Enter a valid 12-digit numeric UPI UTR reference."),
  idempotencyKey: idempotencyKeySchema.optional(),
});

export type SubmitSubscriptionUtrInput = z.infer<typeof submitSubscriptionUtrSchema>;

export const verifySubscriptionPaymentSchema = z.discriminatedUnion("approve", [
  z.object({
    subscriptionId: z.string().uuid("Invalid subscription identifier."),
    approve: z.literal(true),
    note: z.string().trim().max(500).optional(),
  }),
  z.object({
    subscriptionId: z.string().uuid("Invalid subscription identifier."),
    approve: z.literal(false),
    note: z.string().trim().min(3, "Enter a rejection reason (at least 3 characters).").max(500),
  }),
]);

export type VerifySubscriptionPaymentInput = z.infer<typeof verifySubscriptionPaymentSchema>;

export const toggleMealSkipSchema = z.object({
  mealDayId: z.string().uuid("Invalid meal day identifier."),
});

export type ToggleMealSkipInput = z.infer<typeof toggleMealSkipSchema>;
