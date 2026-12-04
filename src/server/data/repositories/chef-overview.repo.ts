// src/server/data/repositories/chef-overview.repo.ts
// Lightweight parallel count and flag queries backing the Chef Portal overview dashboard.
import "server-only";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface ChefOverviewCountsRow {
  readonly activeSchedulesCount: number;
  readonly placedOrdersCount: number;
  readonly hasPrivateComplianceDocs: boolean;
  readonly hasPendingVerification: boolean;
  readonly hasRejectedVerification: boolean;
}

/**
 * Fetches chef overview operational counts and compliance/verification flags in one parallel batch
 * without hydrating full schedule trees, 50 order records, or raw PII strings.
 */
export async function getChefOverviewMetricsRepo(
  client: TypedSupabaseClient,
  userId: string,
  kitchenId: string
): Promise<ChefOverviewCountsRow> {
  const [schedulesRes, placedRes, privateProfileRes, requestsRes] = await Promise.all([
    client
      .from("menu_schedules")
      .select("id", { count: "exact", head: true })
      .eq("kitchen_id", kitchenId)
      .eq("status", "published"),
    client
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("kitchen_id", kitchenId)
      .eq("status", "placed"),
    client
      .from("chef_private_profiles")
      .select("kyc_doc_key, fssai_doc_key")
      .eq("user_id", userId)
      .maybeSingle(),
    client
      .from("chef_verification_requests")
      .select("status")
      .eq("kitchen_id", kitchenId)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const statuses = (requestsRes.data ?? []).map((row) => row.status);
  const hasPendingVerification = statuses.includes("pending");
  const hasRejectedVerification = !hasPendingVerification && statuses.includes("rejected");
  const hasPrivateComplianceDocs = Boolean(
    privateProfileRes.data?.kyc_doc_key && privateProfileRes.data.fssai_doc_key
  );

  return {
    activeSchedulesCount: schedulesRes.error ? 0 : (schedulesRes.count ?? 0),
    placedOrdersCount: placedRes.error ? 0 : (placedRes.count ?? 0),
    hasPrivateComplianceDocs,
    hasPendingVerification,
    hasRejectedVerification,
  };
}
