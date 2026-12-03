// src/server/data/repositories/promos.repo.ts
// Typed repository for anti-fraud promo validation queries, atomic order application/release RPCs, and admin CRUD.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface ApplyPromoRpcResult {
  readonly promo_id: string;
  readonly code: string;
  readonly discount_paise: number;
  readonly food_tax_paise: number;
  readonly grand_total_paise: number;
}

/** Looks up a single promo code by canonical uppercase code string, or `null` when not found. */
export async function getPromoCodeByCodeRepo(
  client: TypedSupabaseClient,
  normalizedCode: string
): Promise<Tables<"promo_codes"> | null> {
  const { data, error } = await client
    .from("promo_codes")
    .select("*")
    .eq("code", normalizedCode)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to validate promo code.");
  }
  return data;
}

/** Counts currently active (`status = 'applied'`) redemptions of `promoId` by `userId`. */
export async function countUserActivePromoRedemptionsRepo(
  client: TypedSupabaseClient,
  promoId: string,
  userId: string
): Promise<number> {
  const { count, error } = await client
    .from("promo_redemptions")
    .select("id", { count: "exact", head: true })
    .eq("promo_id", promoId)
    .eq("user_id", userId)
    .eq("status", "applied");

  if (error) {
    throw mapPostgresError(error, "Unable to check user promo redemption count.");
  }
  return count ?? 0;
}

/** Checks whether `userId` already owns any non-cancelled/non-expired/non-rejected order. */
export async function hasUserPriorActiveOrPaidOrderRepo(
  client: TypedSupabaseClient,
  userId: string
): Promise<boolean> {
  const { count, error } = await client
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("customer_id", userId)
    .not("status", "in", "(cancelled,expired,rejected)");

  if (error) {
    throw mapPostgresError(error, "Unable to verify first-order promo eligibility.");
  }
  return (count ?? 0) > 0;
}

/** Checks whether `addressHash` already redeemed `promoId` with `status = 'applied'`. */
export async function hasAddressFingerprintPromoRedemptionRepo(
  client: TypedSupabaseClient,
  promoId: string,
  addressHash: string
): Promise<boolean> {
  const { count, error } = await client
    .from("promo_redemptions")
    .select("id", { count: "exact", head: true })
    .eq("promo_id", promoId)
    .eq("address_fingerprint_hash", addressHash)
    .eq("status", "applied");

  if (error) {
    throw mapPostgresError(error, "Unable to verify address promo eligibility.");
  }
  return (count ?? 0) > 0;
}

/** Atomically applies and persists a validated promo discount inside `rpc_apply_promo_to_order`. */
export async function applyPromoToOrderRpcRepo(
  serviceClient: TypedSupabaseClient,
  input: {
    readonly orderId: string;
    readonly userId: string;
    readonly promoCode: string;
    readonly addressFingerprintHash?: string | undefined;
  }
): Promise<ApplyPromoRpcResult> {
  const { data, error } = await serviceClient.rpc("rpc_apply_promo_to_order", {
    p_order_id: input.orderId,
    p_user_id: input.userId,
    p_promo_code: input.promoCode,
    ...(input.addressFingerprintHash
      ? { p_address_fingerprint_hash: input.addressFingerprintHash }
      : {}),
  });

  if (error) {
    throw mapPostgresError(error, "Unable to apply promo code to order.");
  }
  return data as unknown as ApplyPromoRpcResult;
}

/** Idempotently releases an applied promo reservation when an order expires or cancels. */
export async function releaseOrderPromoRpcRepo(
  serviceClient: TypedSupabaseClient,
  orderId: string
): Promise<boolean> {
  const { data, error } = await serviceClient.rpc("rpc_release_order_promo", {
    p_order_id: orderId,
  });
  if (error) {
    throw mapPostgresError(error, "Unable to release promo code reservation.");
  }
  return Boolean(data);
}

/** Lists all promo codes sorted newest first strictly for `aal2` Admin console. */
export async function listAdminPromosRepo(
  client: TypedSupabaseClient
): Promise<Tables<"promo_codes">[]> {
  const { data, error } = await client
    .from("promo_codes")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    throw mapPostgresError(error, "Unable to load promo codes.");
  }
  return data ?? [];
}

/** Creates a new promo code (public or user-targeted referral reward). */
export async function createPromoCodeRepo(
  client: TypedSupabaseClient,
  input: {
    readonly code: string;
    readonly title: string;
    readonly description?: string | undefined;
    readonly discountType: "flat_paise" | "percent_bps";
    readonly discountValue: number;
    readonly maxDiscountPaise?: number | null | undefined;
    readonly minOrderPaise: number;
    readonly firstOrderOnly: boolean;
    readonly assignedUserId?: string | null | undefined;
    readonly maxTotalRedemptions?: number | null | undefined;
    readonly maxPerUser: number;
    readonly endsAt?: string | null | undefined;
    readonly createdBy?: string | null | undefined;
  }
): Promise<Tables<"promo_codes">> {
  const { data, error } = await client
    .from("promo_codes")
    .insert({
      code: input.code,
      title: input.title,
      description: input.description ?? null,
      discount_type: input.discountType,
      discount_value: input.discountValue,
      max_discount_paise: input.maxDiscountPaise ?? null,
      min_order_paise: input.minOrderPaise,
      first_order_only: input.firstOrderOnly,
      assigned_user_id: input.assignedUserId ?? null,
      max_total_redemptions: input.maxTotalRedemptions ?? null,
      max_per_user: input.maxPerUser,
      ends_at: input.endsAt ?? null,
      created_by: input.createdBy ?? null,
    })
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to create promo code.");
  }
  return data;
}

/** Toggles `is_active` on a promo code under `aal2` Admin authority. */
export async function toggleAdminPromoActiveRepo(
  client: TypedSupabaseClient,
  promoId: string,
  isActive: boolean
): Promise<Tables<"promo_codes">> {
  const { data, error } = await client
    .from("promo_codes")
    .update({ is_active: isActive })
    .eq("id", promoId)
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to update promo code status.");
  }
  return data;
}
