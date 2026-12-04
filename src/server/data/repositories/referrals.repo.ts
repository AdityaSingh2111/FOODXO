// src/server/data/repositories/referrals.repo.ts
// Typed repository for user referral codes, invite claim persistence, and delivered-order rewards.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/** Reads caller's `profiles.referral_code`, returning null when missing. */
export async function getProfileReferralCodeRepo(
  client: TypedSupabaseClient,
  userId: string
): Promise<string | null> {
  const { data, error } = await client
    .from("profiles")
    .select("referral_code")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to read referral code.");
  }
  return data?.referral_code ?? null;
}

/** Finds an active profile owning `referralCode` using service-role client. */
export async function findProfileByReferralCodeRepo(
  serviceClient: TypedSupabaseClient,
  referralCode: string
): Promise<{ readonly id: string; readonly referral_code: string } | null> {
  const { data, error } = await serviceClient
    .from("profiles")
    .select("id, referral_code, is_active")
    .eq("referral_code", referralCode.trim().toUpperCase())
    .eq("is_active", true)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to look up referral code.");
  }
  if (!data?.referral_code) return null;
  return { id: data.id, referral_code: data.referral_code };
}

/** Sets a generated `referral_code` on `profiles` when absent (service-role fallback). */
export async function setProfileReferralCodeRepo(
  serviceClient: TypedSupabaseClient,
  userId: string,
  code: string
): Promise<string> {
  const { data, error } = await serviceClient
    .from("profiles")
    .update({ referral_code: code })
    .eq("id", userId)
    .select("referral_code")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to provision referral code.");
  }
  return data.referral_code ?? code;
}

/** Fetches the referral claim associated with a referee user ID, or `null` if unclaimed. */
export async function getReferralByRefereeRepo(
  client: TypedSupabaseClient,
  refereeId: string
): Promise<Tables<"referrals"> | null> {
  const { data, error } = await client
    .from("referrals")
    .select("*")
    .eq("referee_id", refereeId)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to check referral claim.");
  }
  return data;
}

/** Lists referrals created by a referrer account for `/settings` metrics. */
export async function listReferralsByReferrerRepo(
  client: TypedSupabaseClient,
  referrerId: string
): Promise<Tables<"referrals">[]> {
  const { data, error } = await client
    .from("referrals")
    .select("*")
    .eq("referrer_id", referrerId)
    .order("created_at", { ascending: false });

  if (error) {
    throw mapPostgresError(error, "Unable to load referral history.");
  }
  return data ?? [];
}

/** Lists single-use reward promos explicitly assigned to `userId`. */
export async function listUserAssignedPromosRepo(
  client: TypedSupabaseClient,
  userId: string
): Promise<Tables<"promo_codes">[]> {
  const { data, error } = await client
    .from("promo_codes")
    .select("*")
    .eq("assigned_user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    throw mapPostgresError(error, "Unable to load earned reward codes.");
  }
  return data ?? [];
}

/** Inserts a pending referral claim cleanly using service-role client after anti-fraud validation. */
export async function insertReferralClaimRepo(
  serviceClient: TypedSupabaseClient,
  input: {
    readonly referrerId: string;
    readonly refereeId: string;
    readonly referralCode: string;
  }
): Promise<Tables<"referrals">> {
  const { data, error } = await serviceClient
    .from("referrals")
    .insert({
      referrer_id: input.referrerId,
      referee_id: input.refereeId,
      referral_code: input.referralCode,
      status: "pending",
    })
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to claim referral code.");
  }
  return data;
}

/** Atomically flips a `'pending'` referral row to `'rewarded'` linking qualifying order & promo ID. */
export async function markReferralRewardedRepo(
  serviceClient: TypedSupabaseClient,
  input: {
    readonly referralId: string;
    readonly qualifyingOrderId: string;
    readonly rewardPromoId?: string | null | undefined;
  }
): Promise<Tables<"referrals"> | null> {
  const { data, error } = await serviceClient
    .from("referrals")
    .update({
      status: "rewarded",
      qualifying_order_id: input.qualifyingOrderId,
      reward_promo_id: input.rewardPromoId ?? null,
      rewarded_at: new Date().toISOString(),
    })
    .eq("id", input.referralId)
    .eq("status", "pending")
    .select("*")
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to mark referral rewarded.");
  }
  return data;
}
