// src/server/data/repositories/partner.repo.ts
// Typed repository for self-serve chef onboarding applications, KYC review RPC, and daily batch prep queries.
import "server-only";

import { z } from "zod";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Json, Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type ChefApplicationRow = Tables<"chef_onboarding_applications"> & {
  readonly localities: { readonly name: string } | null;
};

export interface OwnedKitchenSummaryRow {
  readonly id: string;
  readonly display_name: string;
  readonly status: string;
}

export interface ChefPrepSubscriptionMealRow {
  readonly meal_day_id: string;
  readonly subscription_number: string;
  readonly plan_name: string;
  readonly dietary_type: string;
  readonly meal_slot: string;
  readonly status: string;
  readonly cutoff_at: string;
  readonly customer_name: string;
  readonly area_label: string;
}

export interface ChefPrepSingleOrderRow {
  readonly id: string;
  readonly order_number: string;
  readonly status: string;
  readonly delivery_address_snapshot: Json;
  readonly menu_schedules: {
    readonly service_date: string;
    readonly meal_slot: string;
  } | null;
  readonly order_items: ReadonlyArray<{
    readonly item_name_snapshot: string;
    readonly quantity: number;
  }>;
}

const upsertAppRpcSchema = z.object({
  application_id: z.string().uuid(),
  status: z.string(),
});
export type UpsertChefApplicationRpcResult = z.infer<typeof upsertAppRpcSchema>;

const reviewAppRpcSchema = z.object({
  application_id: z.string().uuid(),
  status: z.string(),
  created_kitchen_id: z.string().uuid().nullable(),
});
export type ReviewChefApplicationRpcResult = z.infer<typeof reviewAppRpcSchema>;

const markDeliveredRpcSchema = z.object({
  meal_day_id: z.string().uuid(),
  status: z.string(),
  remaining_credits: z.number().int(),
  subscription_status: z.string(),
});
export type MarkMealDeliveredRpcResult = z.infer<typeof markDeliveredRpcSchema>;

/** Reads the caller's own chef onboarding application with joined locality label, or null. */
export async function getChefApplicationByUserId(
  client: TypedSupabaseClient,
  userId: string
): Promise<ChefApplicationRow | null> {
  const { data, error } = await client
    .from("chef_onboarding_applications")
    .select("*, localities(name)")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw mapPostgresError(error, "Unable to load chef application.");
  return data;
}

/** Returns the caller's first non-archived owned kitchen summary, or null. */
export async function getOwnedKitchenSummaryByUserId(
  client: TypedSupabaseClient,
  userId: string
): Promise<OwnedKitchenSummaryRow | null> {
  const { data, error } = await client
    .from("kitchens")
    .select("id, display_name, status")
    .eq("owner_profile_id", userId)
    .neq("status", "archived")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) throw mapPostgresError(error, "Unable to verify existing kitchen ownership.");
  return data;
}

/** Creates or updates a chef onboarding draft/submission via atomic `SECURITY DEFINER` RPC. */
export async function upsertAndSubmitChefApplicationRpc(
  client: TypedSupabaseClient,
  input: {
    readonly kitchenName: string;
    readonly localityId: string;
    readonly addressLine: string;
    readonly latitude: number;
    readonly longitude: number;
    readonly deliveryRadiusKm: number;
    readonly fssaiNumber: string;
    readonly cuisineSummary: string;
    readonly isPureVeg: boolean;
    readonly legalFullName?: string | undefined;
    readonly gender?: string | undefined;
    readonly dateOfBirth?: string | undefined;
    readonly privatePhone?: string | undefined;
    readonly guidelinesChecklist: Json;
    readonly kycDocKeys: Json;
    readonly submit: boolean;
  }
): Promise<UpsertChefApplicationRpcResult> {
  const { data, error } = await client.rpc("upsert_and_submit_chef_application", {
    p_kitchen_name: input.kitchenName,
    p_locality_id: input.localityId,
    p_address_line: input.addressLine,
    p_latitude: input.latitude,
    p_longitude: input.longitude,
    p_delivery_radius_km: input.deliveryRadiusKm,
    p_fssai_number: input.fssaiNumber,
    p_cuisine_summary: input.cuisineSummary,
    p_guidelines_checklist: input.guidelinesChecklist,
    p_kyc_doc_keys: input.kycDocKeys,
    p_submit: input.submit,
    p_is_pure_veg: input.isPureVeg,
    ...(input.legalFullName ? { p_legal_full_name: input.legalFullName } : {}),
    ...(input.gender ? { p_gender: input.gender } : {}),
    ...(input.dateOfBirth ? { p_date_of_birth: input.dateOfBirth } : {}),
    ...(input.privatePhone ? { p_private_phone: input.privatePhone } : {}),
  });

  if (error) throw mapPostgresError(error, "Unable to submit chef partner application.");
  return upsertAppRpcSchema.parse(data);
}

/** Reviews a submitted chef onboarding application as an `aal2` admin. */
export async function reviewChefApplicationRpc(
  client: TypedSupabaseClient,
  input: {
    readonly applicationId: string;
    readonly decision: "approved" | "changes_requested" | "rejected";
    readonly note?: string | undefined;
    readonly grantVerifiedBadge?: boolean | undefined;
    readonly fssaiVerified?: boolean | undefined;
  }
): Promise<ReviewChefApplicationRpcResult> {
  const { data, error } = await client.rpc("review_chef_application", {
    p_application_id: input.applicationId,
    p_decision: input.decision,
    ...(input.note ? { p_note: input.note } : {}),
    ...(input.grantVerifiedBadge !== undefined
      ? { p_grant_verified_badge: input.grantVerifiedBadge }
      : {}),
    ...(input.fssaiVerified !== undefined ? { p_fssai_verified: input.fssaiVerified } : {}),
  });

  if (error) throw mapPostgresError(error, "Unable to record chef application review.");
  return reviewAppRpcSchema.parse(data);
}

/** Marks a scheduled subscription meal day delivered for today/past and decrements credits atomically. */
export async function markSubscriptionMealDeliveredRpc(
  client: TypedSupabaseClient,
  mealDayId: string
): Promise<MarkMealDeliveredRpcResult> {
  const { data, error } = await client.rpc("mark_subscription_meal_delivered", {
    p_meal_day_id: mealDayId,
  });

  if (error) throw mapPostgresError(error, "Unable to mark meal delivered.");
  return markDeliveredRpcSchema.parse(data);
}

/** Lists active subscription meals scheduled, skipped, or delivered on `serviceDate` for chef prep. */
export async function listChefPrepSubscriptionMealsRpc(
  client: TypedSupabaseClient,
  kitchenId: string,
  serviceDate: string
): Promise<ChefPrepSubscriptionMealRow[]> {
  const { data, error } = await client.rpc("list_chef_prep_subscription_meals", {
    p_kitchen_id: kitchenId,
    p_service_date: serviceDate,
  });

  if (error) throw mapPostgresError(error, "Unable to load subscription batch counts.");
  return data ?? [];
}

/** Lists confirmed single pre-orders for a kitchen on a target IST service date. */
export async function listChefPrepSingleOrdersForDate(
  client: TypedSupabaseClient,
  kitchenId: string,
  serviceDate: string
): Promise<ChefPrepSingleOrderRow[]> {
  const { data, error } = await client
    .from("orders")
    .select(
      "id, order_number, status, delivery_address_snapshot, menu_schedules!inner(service_date, meal_slot), order_items(item_name_snapshot, quantity)"
    )
    .eq("kitchen_id", kitchenId)
    .eq("menu_schedules.service_date", serviceDate)
    .in("status", ["placed", "accepted", "preparing", "ready_for_pickup"])
    .order("created_at", { ascending: true });

  if (error) throw mapPostgresError(error, "Unable to load single-meal pre-orders for prep.");
  return data ?? [];
}
