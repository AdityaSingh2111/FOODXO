// src/server/data/repositories/subscriptions.types.ts
// Shared TypeScript row types and Zod RPC result schemas for tiffin subscriptions repository.
import "server-only";

import { z } from "zod";

import type { Json, Tables } from "@/server/data/database.types";

export type TiffinPlanRow = Tables<"tiffin_plans">;
export type SubscriptionRow = Tables<"tiffin_subscriptions">;
export type SubscriptionMealDayRow = Tables<"subscription_meal_days">;

export interface SubscriptionListRow extends SubscriptionRow {
  readonly kitchens: {
    readonly id: string;
    readonly slug: string;
    readonly display_name: string;
  } | null;
  readonly tiffin_plans: {
    readonly id: string;
    readonly name: string;
    readonly plan_type: string;
    readonly meal_slot: string;
    readonly dietary_type: string;
    readonly cutoff_time_ist: string;
    readonly service_days: string;
    readonly max_skips: number;
  } | null;
}

export interface SubscriptionDetailRow extends SubscriptionRow {
  readonly kitchens: {
    readonly id: string;
    readonly slug: string;
    readonly display_name: string;
  } | null;
  readonly tiffin_plans: {
    readonly id: string;
    readonly name: string;
    readonly plan_type: string;
    readonly meal_slot: string;
    readonly dietary_type: string;
    readonly cutoff_time_ist: string;
    readonly service_days: string;
    readonly max_skips: number;
    readonly weekly_menu: Json;
  } | null;
  readonly addresses: {
    readonly id: string;
    readonly label: string;
    readonly line1: string;
    readonly landmark: string;
    readonly pincode: string;
  } | null;
  readonly mealDays: readonly SubscriptionMealDayRow[];
}

export interface PendingAdminSubscriptionRow {
  readonly id: string;
  readonly subscriptionNumber: string;
  readonly totalPaise: number;
  readonly totalCredits: number;
  readonly startDate: string;
  readonly upiUtr: string | null;
  readonly paymentSubmittedAt: string | null;
  readonly customerName: string;
  readonly kitchenName: string;
  readonly planName: string;
}

export const createSubscriptionRpcSchema = z.object({
  subscription_id: z.string().uuid(),
  subscription_number: z.string(),
  status: z.string(),
  total_paise: z.number().int(),
  max_skips: z.number().int().optional(),
  valid_until: z.string().optional(),
});
export type CreateSubscriptionRpcResult = z.infer<typeof createSubscriptionRpcSchema>;

export const submitUtrRpcSchema = z.object({
  subscription_id: z.string().uuid(),
  subscription_number: z.string(),
  status: z.string(),
  upi_utr: z.string(),
});
export type SubmitSubscriptionUtrRpcResult = z.infer<typeof submitUtrRpcSchema>;

export const verifyPaymentRpcSchema = z.object({
  subscription_id: z.string().uuid(),
  subscription_number: z.string(),
  status: z.string(),
});
export type VerifySubscriptionPaymentRpcResult = z.infer<typeof verifyPaymentRpcSchema>;

export const toggleMealSkipRpcSchema = z.object({
  meal_day_id: z.string().uuid(),
  new_status: z.enum(["scheduled", "skipped"]),
  rollover_meal_day_id: z.string().uuid().nullable().optional(),
  rollover_service_date: z.string().nullable().optional(),
  removed_rollover_date: z.string().nullable().optional(),
  skips_used: z.number().int().optional(),
  max_skips: z.number().int().optional(),
});
export type ToggleMealSkipRpcResult = z.infer<typeof toggleMealSkipRpcSchema>;
