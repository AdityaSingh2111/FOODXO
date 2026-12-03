// src/server/data/repositories/admin-ops.repo.ts
// Typed repository for AAL2 Admin Ops KPIs, Chef KYC onboarding queue, and GPS demand waitlist logs.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";
import { createServiceRoleClient } from "@/server/data/supabase/service";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface AdminDailyOpsSummaryRow {
  readonly activeSubscriptions: number;
  readonly todayMealsScheduled: number;
  readonly todayMealsDelivered: number;
  readonly todayMealsSkipped: number;
  readonly todaySingleOrders: number;
  readonly pendingOrderUtrs: number;
  readonly pendingSubscriptionUtrs: number;
  readonly pendingPartnerApplications: number;
  readonly pendingVerificationRequests: number;
  readonly pendingRefunds: number;
  readonly totalDemandPings: number;
  readonly failedWebhookCount?: number | undefined;
}

export interface AdminChefApplicationJoinedRow extends Tables<"chef_onboarding_applications"> {
  readonly localities: { readonly name: string } | null;
  readonly applicantName: string;
  readonly applicantEmail: string | null;
}

export type DemandWaitlistRow = Tables<"location_demand_waitlist">;

/** Fetches real-time daily meal, subscription, KYC, refund, and demand KPI counts in parallel. */
export async function getAdminDailyOpsSummary(
  client: TypedSupabaseClient,
  todayIst: string
): Promise<AdminDailyOpsSummaryRow> {
  const [
    activeSubsRes,
    mealDaysRes,
    singleOrdersRes,
    pendingOrderUtrsRes,
    pendingSubUtrsRes,
    pendingPartnersRes,
    pendingVerificationsRes,
    pendingRefundsRes,
    demandPingsRes,
    failedWebhooksRes,
  ] = await Promise.all([
    client
      .from("tiffin_subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("status", "active"),
    client
      .from("subscription_meal_days")
      .select("status")
      .eq("service_date", todayIst)
      .in("status", ["scheduled", "delivered", "skipped"]),
    client
      .from("orders")
      .select("id, menu_schedules!inner(service_date)", { count: "exact", head: true })
      .eq("menu_schedules.service_date", todayIst)
      .in("status", ["placed", "accepted", "preparing", "ready_for_pickup", "delivered"]),
    client
      .from("payments")
      .select("id", { count: "exact", head: true })
      .in("status", ["submitted", "under_review"]),
    client
      .from("tiffin_subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("status", "payment_submitted"),
    client
      .from("chef_onboarding_applications")
      .select("id", { count: "exact", head: true })
      .eq("status", "submitted"),
    client
      .from("chef_verification_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    client
      .from("refunds")
      .select("id", { count: "exact", head: true })
      .in("status", ["requested", "approved"]),
    client.from("location_demand_waitlist").select("id", { count: "exact", head: true }),
    client
      .from("webhook_events")
      .select("id", { count: "exact", head: true })
      .eq("status", "failed"),
  ]);

  for (const res of [
    activeSubsRes,
    mealDaysRes,
    singleOrdersRes,
    pendingOrderUtrsRes,
    pendingSubUtrsRes,
    pendingPartnersRes,
    pendingVerificationsRes,
    pendingRefundsRes,
    demandPingsRes,
    failedWebhooksRes,
  ]) {
    if (res.error) throw mapPostgresError(res.error, "Unable to load admin operations summary.");
  }

  let scheduled = 0;
  let delivered = 0;
  let skipped = 0;
  for (const row of mealDaysRes.data ?? []) {
    if (row.status === "scheduled") scheduled += 1;
    else if (row.status === "delivered") delivered += 1;
    else if (row.status === "skipped") skipped += 1;
  }

  return {
    activeSubscriptions: activeSubsRes.count ?? 0,
    todayMealsScheduled: scheduled,
    todayMealsDelivered: delivered,
    todayMealsSkipped: skipped,
    todaySingleOrders: singleOrdersRes.count ?? 0,
    pendingOrderUtrs: pendingOrderUtrsRes.count ?? 0,
    pendingSubscriptionUtrs: pendingSubUtrsRes.count ?? 0,
    pendingPartnerApplications: pendingPartnersRes.count ?? 0,
    pendingVerificationRequests: pendingVerificationsRes.count ?? 0,
    pendingRefunds: pendingRefundsRes.count ?? 0,
    totalDemandPings: demandPingsRes.count ?? 0,
    failedWebhookCount: failedWebhooksRes.count ?? 0,
  };
}

/** Lists chef onboarding applications ordered with `submitted` first, enriched with name and email. */
export async function listAdminChefApplications(
  client: TypedSupabaseClient
): Promise<AdminChefApplicationJoinedRow[]> {
  const { data, error } = await client
    .from("chef_onboarding_applications")
    .select("*, localities(name)")
    .order("updated_at", { ascending: false });

  if (error) throw mapPostgresError(error, "Unable to load chef KYC applications.");
  const rows = data ?? [];
  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const namesById = new Map<string, string>();
  const emailsById = new Map<string, string>();

  if (userIds.length > 0) {
    const { data: profiles } = await client
      .from("profiles")
      .select("id, full_name")
      .in("id", userIds);
    for (const p of profiles ?? []) namesById.set(p.id, p.full_name);

    try {
      const svc = createServiceRoleClient();
      const emailLookups = await Promise.all(
        userIds.map(async (uid) => {
          const { data: authData } = await svc.auth.admin.getUserById(uid);
          return { uid, email: authData.user?.email ?? null };
        })
      );
      for (const entry of emailLookups) {
        if (entry.email) emailsById.set(entry.uid, entry.email);
      }
    } catch {
      // Service-role auth lookup skipped gracefully when offline/mocked.
    }
  }

  return rows
    .sort((a, b) => {
      const aSubmitted = a.status === "submitted" ? 0 : 1;
      const bSubmitted = b.status === "submitted" ? 0 : 1;
      if (aSubmitted !== bSubmitted) return aSubmitted - bSubmitted;
      return b.updated_at.localeCompare(a.updated_at);
    })
    .map((row) => ({
      ...row,
      applicantName: namesById.get(row.user_id) ?? "Applicant Chef",
      applicantEmail: emailsById.get(row.user_id) ?? null,
    }));
}

/** Fetches raw `kyc_doc_keys`, applicant `user_id`, and `kitchen_name` for a single application, or null. */
export async function getAdminChefApplicationSummaryById(
  client: TypedSupabaseClient,
  applicationId: string
): Promise<{
  readonly user_id: string;
  readonly kitchen_name: string;
  readonly kyc_doc_keys: Tables<"chef_onboarding_applications">["kyc_doc_keys"];
} | null> {
  const { data, error } = await client
    .from("chef_onboarding_applications")
    .select("user_id, kitchen_name, kyc_doc_keys")
    .eq("id", applicationId)
    .maybeSingle();

  if (error) throw mapPostgresError(error, "Unable to load chef application details.");
  return data ?? null;
}

/** Fetches raw `kyc_doc_keys` metadata for a single chef application by ID, or null. */
export async function getAdminChefApplicationKycMeta(
  client: TypedSupabaseClient,
  applicationId: string
): Promise<Tables<"chef_onboarding_applications">["kyc_doc_keys"] | null> {
  const { data, error } = await client
    .from("chef_onboarding_applications")
    .select("kyc_doc_keys")
    .eq("id", applicationId)
    .maybeSingle();

  if (error) throw mapPostgresError(error, "Unable to load chef application documents.");
  return data?.kyc_doc_keys ?? null;
}

/** Lists unserviceable-area GPS waitlist entries newest-first for Admin Demand Radar aggregation. */
export async function listAdminLocationDemandWaitlist(
  client: TypedSupabaseClient
): Promise<DemandWaitlistRow[]> {
  const { data, error } = await client
    .from("location_demand_waitlist")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw mapPostgresError(error, "Unable to load location demand waitlist.");
  return data ?? [];
}
