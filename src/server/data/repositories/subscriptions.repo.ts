// src/server/data/repositories/subscriptions.repo.ts
// Typed repository for tiffin plans, subscriptions, meal schedules, and atomic subscription RPCs.
import "server-only";

import { z } from "zod";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Json, Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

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

const createSubscriptionRpcSchema = z.object({
  subscription_id: z.string().uuid(),
  subscription_number: z.string(),
  status: z.string(),
  total_paise: z.number().int(),
});
export type CreateSubscriptionRpcResult = z.infer<typeof createSubscriptionRpcSchema>;

const submitUtrRpcSchema = z.object({
  subscription_id: z.string().uuid(),
  subscription_number: z.string(),
  status: z.string(),
  upi_utr: z.string(),
});
export type SubmitSubscriptionUtrRpcResult = z.infer<typeof submitUtrRpcSchema>;

const verifyPaymentRpcSchema = z.object({
  subscription_id: z.string().uuid(),
  subscription_number: z.string(),
  status: z.string(),
});
export type VerifySubscriptionPaymentRpcResult = z.infer<typeof verifyPaymentRpcSchema>;

const toggleMealSkipRpcSchema = z.object({
  meal_day_id: z.string().uuid(),
  new_status: z.enum(["scheduled", "skipped"]),
  rollover_meal_day_id: z.string().uuid().nullable().optional(),
  rollover_service_date: z.string().nullable().optional(),
  removed_rollover_date: z.string().nullable().optional(),
});
export type ToggleMealSkipRpcResult = z.infer<typeof toggleMealSkipRpcSchema>;

/** Lists active tiffin plans configured for an approved kitchen ordered by meal credits ascending. */
export async function listActiveTiffinPlansByKitchen(
  client: TypedSupabaseClient,
  kitchenId: string
): Promise<TiffinPlanRow[]> {
  const { data, error } = await client
    .from("tiffin_plans")
    .select("*")
    .eq("kitchen_id", kitchenId)
    .eq("is_active", true)
    .order("meal_credits", { ascending: true });

  if (error) throw mapPostgresError(error, "Unable to load tiffin plans.");
  return data ?? [];
}

/** Lists a customer's subscriptions newest-first with joined kitchen and plan summaries. */
export async function listSubscriptionsByCustomer(
  client: TypedSupabaseClient,
  customerId: string
): Promise<SubscriptionListRow[]> {
  const { data, error } = await client
    .from("tiffin_subscriptions")
    .select(
      "*, kitchens(id, slug, display_name), tiffin_plans(id, name, plan_type, meal_slot, dietary_type, cutoff_time_ist)"
    )
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false });

  if (error) throw mapPostgresError(error, "Unable to load your tiffin subscriptions.");
  return data ?? [];
}

/** Fetches a single subscription with kitchen, plan, address, and sorted Mon-Sat meal schedule. */
export async function getSubscriptionDetailById(
  client: TypedSupabaseClient,
  subscriptionId: string
): Promise<SubscriptionDetailRow | null> {
  const { data: sub, error: subErr } = await client
    .from("tiffin_subscriptions")
    .select(
      "*, kitchens(id, slug, display_name), tiffin_plans(id, name, plan_type, meal_slot, dietary_type, cutoff_time_ist, weekly_menu), addresses(id, label, line1, landmark, pincode)"
    )
    .eq("id", subscriptionId)
    .maybeSingle();

  if (subErr) throw mapPostgresError(subErr, "Unable to load subscription details.");
  if (!sub) return null;

  const { data: mealDays, error: daysErr } = await client
    .from("subscription_meal_days")
    .select("*")
    .eq("subscription_id", subscriptionId)
    .order("service_date", { ascending: true });

  if (daysErr) throw mapPostgresError(daysErr, "Unable to load meal schedule.");
  return { ...sub, mealDays: mealDays ?? [] };
}

/** Lists submitted subscription UTR entries FIFO for `aal2` admin verification. */
export async function listPendingSubscriptionPayments(
  client: TypedSupabaseClient
): Promise<PendingAdminSubscriptionRow[]> {
  const { data, error } = await client
    .from("tiffin_subscriptions")
    .select(
      "id, subscription_number, customer_id, total_paise, total_credits, start_date, upi_utr, payment_submitted_at, kitchens(display_name), tiffin_plans(name)"
    )
    .eq("status", "payment_submitted")
    .order("payment_submitted_at", { ascending: true });

  if (error) throw mapPostgresError(error, "Unable to load subscription payment queue.");
  const rows = data ?? [];
  const customerIds = [...new Set(rows.map((r) => r.customer_id))];
  const namesById = new Map<string, string>();
  if (customerIds.length > 0) {
    const { data: profiles } = await client
      .from("profiles")
      .select("id, full_name")
      .in("id", customerIds);
    for (const p of profiles ?? []) namesById.set(p.id, p.full_name);
  }
  return rows.map((row) => ({
    id: row.id,
    subscriptionNumber: row.subscription_number,
    totalPaise: row.total_paise,
    totalCredits: row.total_credits,
    startDate: row.start_date,
    upiUtr: row.upi_utr,
    paymentSubmittedAt: row.payment_submitted_at,
    customerName: namesById.get(row.customer_id) ?? "Customer",
    kitchenName: row.kitchens?.display_name ?? "Home kitchen",
    planName: row.tiffin_plans?.name ?? "Tiffin Plan",
  }));
}

/** Calls `create_tiffin_subscription` RPC atomically computing price and generating Mon-Sat schedule. */
export async function createTiffinSubscriptionRpc(
  client: TypedSupabaseClient,
  input: { readonly planId: string; readonly addressId: string; readonly startDate: string }
): Promise<CreateSubscriptionRpcResult> {
  const { data, error } = await client.rpc("create_tiffin_subscription", {
    p_plan_id: input.planId,
    p_address_id: input.addressId,
    p_start_date: input.startDate,
  });
  if (error) throw mapPostgresError(error, "Unable to create tiffin subscription.");
  return createSubscriptionRpcSchema.parse(data);
}

/** Calls `submit_subscription_utr` RPC recording the customer's 12-digit UPI UTR reference. */
export async function submitSubscriptionUtrRpc(
  client: TypedSupabaseClient,
  input: { readonly subscriptionId: string; readonly utr: string }
): Promise<SubmitSubscriptionUtrRpcResult> {
  const { data, error } = await client.rpc("submit_subscription_utr", {
    p_subscription_id: input.subscriptionId,
    p_utr: input.utr,
  });
  if (error) throw mapPostgresError(error, "Unable to submit UPI UTR for subscription.");
  return submitUtrRpcSchema.parse(data);
}

/** Calls `verify_subscription_payment` RPC as an `aal2` admin to activate or reject payment. */
export async function verifySubscriptionPaymentRpc(
  client: TypedSupabaseClient,
  input: {
    readonly subscriptionId: string;
    readonly approve: boolean;
    readonly note?: string | undefined;
  }
): Promise<VerifySubscriptionPaymentRpcResult> {
  const { data, error } = await client.rpc("verify_subscription_payment", {
    p_subscription_id: input.subscriptionId,
    p_approve: input.approve,
    ...(input.note ? { p_note: input.note } : {}),
  });
  if (error) throw mapPostgresError(error, "Unable to verify subscription payment.");
  return verifyPaymentRpcSchema.parse(data);
}

/** Calls `toggle_subscription_meal_skip` RPC enforcing IST cut-off and rolling Mon-Sat credits. */
export async function toggleSubscriptionMealSkipRpc(
  client: TypedSupabaseClient,
  mealDayId: string
): Promise<ToggleMealSkipRpcResult> {
  const { data, error } = await client.rpc("toggle_subscription_meal_skip", {
    p_meal_day_id: mealDayId,
  });
  if (error) throw mapPostgresError(error, "Unable to update scheduled meal.");
  return toggleMealSkipRpcSchema.parse(data);
}
