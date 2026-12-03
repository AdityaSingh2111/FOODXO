// src/server/data/repositories/broadcasts.repo.ts
// Service-role audience resolution and campaign persistence for AAL2 manual admin broadcasts.
import "server-only";

import { uuidSchema } from "@/lib/validation";
import { mapPostgresError } from "@/server/data/pg-error";

import type { BroadcastAudienceSegment } from "@/lib/domain/notifications.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface ResolveAudienceInput {
  readonly segment: BroadcastAudienceSegment;
  readonly localityId?: string | null | undefined;
  readonly singleUserTarget?: string | null | undefined;
  readonly operationalNotice?: boolean | undefined;
}

export interface BroadcastCampaignRow {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly action_url: string | null;
  readonly audience_segment: string;
  readonly audience_locality_id: string | null;
  readonly status: string;
  readonly target_count: number;
  readonly sent_count: number;
  readonly sent_at: string | null;
  readonly created_at: string;
}

async function filterActiveUserIds(
  client: TypedSupabaseClient,
  candidateIds: readonly string[]
): Promise<string[]> {
  const unique = [...new Set(candidateIds)];
  if (unique.length === 0) return [];

  const active: string[] = [];
  for (let i = 0; i < unique.length; i += 200) {
    const chunk = unique.slice(i, i + 200);
    const { data, error } = await client
      .from("profiles")
      .select("id")
      .in("id", chunk)
      .eq("is_active", true);
    if (error) throw mapPostgresError(error, "Unable to filter active user profiles.");
    for (const row of data ?? []) active.push(row.id);
  }
  return active;
}

async function listMarketingOptInUserIds(client: TypedSupabaseClient): Promise<Set<string>> {
  const { data, error } = await client
    .from("notification_preferences")
    .select("user_id")
    .eq("marketing_opt_in", true);
  if (error) throw mapPostgresError(error, "Unable to resolve marketing opt-in preferences.");
  return new Set((data ?? []).map((row) => row.user_id));
}

async function resolveUserIdByEmail(
  client: TypedSupabaseClient,
  email: string
): Promise<string | null> {
  const target = email.trim().toLowerCase();
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage: 200 });
    if (error) break;
    const match = data.users.find((u) => u.email?.toLowerCase() === target);
    if (match) return match.id;
    if (data.users.length < 200) break;
  }
  return null;
}

/** Resolves deduplicated active user UUIDs matching an admin broadcast audience & opt-in filter. */
export async function resolveBroadcastRecipientIds(
  client: TypedSupabaseClient,
  input: ResolveAudienceInput
): Promise<string[]> {
  if (input.segment === "single_user") {
    const raw = input.singleUserTarget?.trim() ?? "";
    if (!raw) return [];
    const uid = uuidSchema.safeParse(raw).success ? raw : await resolveUserIdByEmail(client, raw);
    if (!uid) return [];
    return filterActiveUserIds(client, [uid]);
  }

  if (input.segment === "all_chefs") {
    const { data, error } = await client
      .from("kitchens")
      .select("owner_profile_id")
      .eq("status", "approved");
    if (error) throw mapPostgresError(error, "Unable to list approved chef accounts.");
    return filterActiveUserIds(
      client,
      (data ?? []).map((k) => k.owner_profile_id)
    );
  }

  if (input.segment === "all_opted_in") {
    const optedIn = await listMarketingOptInUserIds(client);
    return filterActiveUserIds(client, [...optedIn]);
  }

  if (input.segment === "locality_customers") {
    if (!input.localityId) return [];
    const [optedIn, addrRes] = await Promise.all([
      listMarketingOptInUserIds(client),
      client.from("addresses").select("profile_id").eq("locality_id", input.localityId),
    ]);
    if (addrRes.error) throw mapPostgresError(addrRes.error, "Unable to query locality addresses.");
    const candidates = (addrRes.data ?? [])
      .map((a) => a.profile_id)
      .filter((id) => optedIn.has(id));
    return filterActiveUserIds(client, candidates);
  }

  // active_subscribers: enforces marketing_opt_in unless marked operational service notice.
  const subsRes = await client
    .from("tiffin_subscriptions")
    .select("customer_id")
    .eq("status", "active");
  if (subsRes.error) throw mapPostgresError(subsRes.error, "Unable to list active subscribers.");

  const subscriberIds = [...new Set((subsRes.data ?? []).map((s) => s.customer_id))];
  if (input.operationalNotice) {
    return filterActiveUserIds(client, subscriberIds);
  }
  const optedIn = await listMarketingOptInUserIds(client);
  return filterActiveUserIds(
    client,
    subscriberIds.filter((id) => optedIn.has(id))
  );
}

/** Inserts an in-progress `broadcast_campaigns` record before batched delivery begins. */
export async function createBroadcastCampaignRow(
  client: TypedSupabaseClient,
  input: {
    readonly createdBy: string;
    readonly title: string;
    readonly body: string;
    readonly actionUrl: string | null;
    readonly audienceSegment: BroadcastAudienceSegment;
    readonly audienceLocalityId: string | null;
    readonly targetCount: number;
  }
): Promise<string> {
  const { data, error } = await client
    .from("broadcast_campaigns")
    .insert({
      created_by: input.createdBy,
      title: input.title,
      body: input.body,
      action_url: input.actionUrl,
      audience_segment: input.audienceSegment,
      audience_locality_id: input.audienceLocalityId,
      status: "sending",
      target_count: input.targetCount,
      sent_count: 0,
    })
    .select("id")
    .single();

  if (error) throw mapPostgresError(error, "Unable to create broadcast campaign.");
  return data.id;
}

/** Marks a `broadcast_campaigns` record `'sent'` or `'failed'` with accurate delivery counts. */
export async function finalizeBroadcastCampaignRow(
  client: TypedSupabaseClient,
  campaignId: string,
  result: { readonly status: "sent" | "failed"; readonly sentCount: number }
): Promise<void> {
  const { error } = await client
    .from("broadcast_campaigns")
    .update({
      status: result.status,
      sent_count: result.sentCount,
      sent_at: new Date().toISOString(),
    })
    .eq("id", campaignId);

  if (error) throw mapPostgresError(error, "Unable to finalize broadcast campaign status.");
}

/** Lists recent admin broadcast campaigns newest-first with locality labels. */
export async function listRecentBroadcastCampaigns(
  client: TypedSupabaseClient,
  limit = 25
): Promise<BroadcastCampaignRow[]> {
  const { data, error } = await client
    .from("broadcast_campaigns")
    .select(
      "id, title, body, action_url, audience_segment, audience_locality_id, status, target_count, sent_count, sent_at, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw mapPostgresError(error, "Unable to load broadcast campaign history.");
  return data ?? [];
}
