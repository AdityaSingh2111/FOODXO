// src/server/data/repositories/catalog-discovery.repo.ts
// Lightweight batch queries for public kitchen schedule cutoffs used on discovery cards.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface PublicKitchenScheduleCutoffRow {
  readonly kitchen_id: string;
  readonly meal_slot: string;
  readonly order_cutoff_at: string;
}

/**
 * Lists published meal schedules with cutoffs strictly after `afterIso`, ordered soonest-first.
 */
export async function listUpcomingPublishedScheduleCutoffs(
  client: TypedSupabaseClient,
  kitchenIds: readonly string[],
  afterIso: string
): Promise<PublicKitchenScheduleCutoffRow[]> {
  if (kitchenIds.length === 0) {
    return [];
  }

  const { data, error } = await client
    .from("menu_schedules")
    .select("kitchen_id, meal_slot, order_cutoff_at")
    .in("kitchen_id", [...kitchenIds])
    .eq("status", "published")
    .gt("order_cutoff_at", afterIso)
    .order("order_cutoff_at", { ascending: true });

  if (error) {
    throw mapPostgresError(error, "Unable to fetch upcoming kitchen meal schedules.");
  }

  return data ?? [];
}
