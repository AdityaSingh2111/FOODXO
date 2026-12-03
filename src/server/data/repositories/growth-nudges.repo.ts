// src/server/data/repositories/growth-nudges.repo.ts
// Read-only candidate queries for opt-in marketing meal cutoff reminders and weekly reorder nudges.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface OptedInNudgeCustomer {
  readonly userId: string;
}

export interface RecentDeliveredReorderCandidate {
  readonly userId: string;
  readonly lastKitchenName: string;
  readonly lastKitchenSlug: string;
}

/** Lists active user IDs who explicitly enabled `marketing_opt_in = true`. */
export async function listMarketingOptedInActiveUserIdsRepo(
  serviceClient: TypedSupabaseClient,
  limit = 250
): Promise<string[]> {
  const { data: prefs, error: prefsErr } = await serviceClient
    .from("notification_preferences")
    .select("user_id")
    .eq("marketing_opt_in", true)
    .limit(limit);

  if (prefsErr) {
    throw mapPostgresError(prefsErr, "Unable to query marketing preferences.");
  }

  const candidateIds = (prefs ?? []).map((p) => p.user_id);
  if (candidateIds.length === 0) return [];

  const { data: profiles, error: profErr } = await serviceClient
    .from("profiles")
    .select("id")
    .in("id", candidateIds)
    .eq("is_active", true)
    .is("deletion_requested_at", null);

  if (profErr) {
    throw mapPostgresError(profErr, "Unable to verify active profiles for nudges.");
  }
  return (profiles ?? []).map((p) => p.id);
}

/** Lists user IDs who already placed a non-cancelled order today for the given service date. */
export async function listUserIdsWithOrdersSinceRepo(
  serviceClient: TypedSupabaseClient,
  sinceIso: string
): Promise<Set<string>> {
  const { data, error } = await serviceClient
    .from("orders")
    .select("customer_id")
    .gte("created_at", sinceIso)
    .not("status", "in", '("cancelled","rejected","expired")')
    .limit(1000);

  if (error) {
    throw mapPostgresError(error, "Unable to inspect recent order activity.");
  }
  return new Set((data ?? []).map((row) => row.customer_id));
}

/** Finds user IDs among candidates who favorited an approved accepting kitchen for cutoff nudges. */
export async function listFavoriteNudgeTargetsRepo(
  serviceClient: TypedSupabaseClient,
  candidateUserIds: readonly string[],
  limit = 150
): Promise<Map<string, { readonly kitchenName: string; readonly kitchenSlug: string }>> {
  if (candidateUserIds.length === 0) return new Map();

  const { data, error } = await serviceClient
    .from("favorite_kitchens")
    .select("user_id, kitchens!inner(display_name, slug, status, is_accepting_orders)")
    .in("user_id", [...candidateUserIds])
    .eq("kitchens.status", "approved")
    .eq("kitchens.is_accepting_orders", true)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw mapPostgresError(error, "Unable to inspect favorite kitchens for nudges.");
  }

  const out = new Map<string, { readonly kitchenName: string; readonly kitchenSlug: string }>();
  for (const row of (data ?? []) as unknown as Array<{
    user_id: string;
    kitchens: { display_name: string; slug: string } | null;
  }>) {
    if (!out.has(row.user_id) && row.kitchens) {
      out.set(row.user_id, {
        kitchenName: row.kitchens.display_name,
        kitchenSlug: row.kitchens.slug,
      });
    }
  }
  return out;
}

/** Lists latest delivered kitchen details per opted-in user ordered inside a 5–14 day window. */
export async function listWeeklyReorderCandidatesRepo(
  serviceClient: TypedSupabaseClient,
  candidateUserIds: readonly string[],
  windowStartIso: string,
  windowEndIso: string
): Promise<RecentDeliveredReorderCandidate[]> {
  if (candidateUserIds.length === 0) return [];

  const { data, error } = await serviceClient
    .from("orders")
    .select("customer_id, created_at, kitchens!inner(display_name, slug, status)")
    .in("customer_id", [...candidateUserIds])
    .in("status", ["delivered", "completed"])
    .eq("kitchens.status", "approved")
    .gte("created_at", windowStartIso)
    .lte("created_at", windowEndIso)
    .order("created_at", { ascending: false })
    .limit(300);

  if (error) {
    throw mapPostgresError(error, "Unable to load weekly reorder nudge candidates.");
  }

  const seen = new Set<string>();
  const results: RecentDeliveredReorderCandidate[] = [];
  for (const row of (data ?? []) as unknown as Array<{
    customer_id: string;
    kitchens: { display_name: string; slug: string } | null;
  }>) {
    if (seen.has(row.customer_id) || !row.kitchens) continue;
    seen.add(row.customer_id);
    results.push({
      userId: row.customer_id,
      lastKitchenName: row.kitchens.display_name,
      lastKitchenSlug: row.kitchens.slug,
    });
  }
  return results;
}
