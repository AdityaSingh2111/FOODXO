// src/server/orchestrators/chef-overview.orchestrator.ts
// Consolidated single-auth orchestrator for Chef Portal overview (`/chef`).
import "server-only";

import { authorize } from "@/server/auth/authorize";
import { getChefOverviewMetricsRepo, getKitchenByOwnerId } from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";

import type { PublicKitchenRow } from "@/server/data/repositories";

export interface ChefOverviewSnapshot {
  readonly kitchen: PublicKitchenRow;
  readonly activeSchedulesCount: number;
  readonly placedOrdersCount: number;
  readonly isMissingDocs: boolean;
  readonly hasPendingRequest: boolean;
  readonly hasRejectedRequest: boolean;
}

/**
 * Verifies chef role once, resolves the owned kitchen once, and fetches dashboard counts and
 * verification flags in a single parallel batch. Returns `null` when no kitchen is registered.
 */
export async function getChefOverviewSnapshot(): Promise<ChefOverviewSnapshot | null> {
  const db = await createServerSupabaseClient();
  const actor = await authorize({ requiredRole: "chef", client: db });
  const kitchen = await getKitchenByOwnerId(db, actor.userId);
  if (!kitchen) {
    return null;
  }

  const metrics = await getChefOverviewMetricsRepo(db, actor.userId, kitchen.id);
  const isMissingDocs = !metrics.hasPrivateComplianceDocs || !kitchen.cover_image_url;

  return {
    kitchen,
    activeSchedulesCount: metrics.activeSchedulesCount,
    placedOrdersCount: metrics.placedOrdersCount,
    isMissingDocs,
    hasPendingRequest: metrics.hasPendingVerification,
    hasRejectedRequest: metrics.hasRejectedVerification,
  };
}
