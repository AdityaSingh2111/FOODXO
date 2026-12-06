// src/server/data/repositories/ops-alerts.repo.ts
// Bounded queries for overdue support tickets, stale unverified UTRs, and daily ops digest counts.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface OverdueSupportTicketRow {
  readonly id: string;
  readonly ticket_number: string;
  readonly priority: string;
  readonly subject: string;
  readonly sla_due_at: string;
}

export interface StaleSubmittedOrderUtrRow {
  readonly id: string;
  readonly order_id: string | null;
  readonly submitted_utr: string | null;
  readonly utr_submitted_at: string | null;
}

export interface StaleSubmittedSubscriptionUtrRow {
  readonly id: string;
  readonly subscription_number: string;
  readonly upi_utr: string | null;
  readonly payment_submitted_at: string | null;
}

/** Lists open/in-progress support tickets whose `sla_due_at` deadline has elapsed. */
export async function listOverdueOpenSupportTicketsRepo(
  client: TypedSupabaseClient,
  nowIso: string,
  limit = 25
): Promise<OverdueSupportTicketRow[]> {
  const { data, error } = await client
    .from("support_tickets")
    .select("id, ticket_number, priority, subject, sla_due_at")
    .in("status", ["open", "in_progress"])
    .lte("sla_due_at", nowIso)
    .order("sla_due_at", { ascending: true })
    .limit(Math.max(1, Math.min(limit, 50)));

  if (error) {
    throw mapPostgresError(error, "Unable to query overdue support tickets.");
  }

  return data ?? [];
}

/** Lists Manual UPI order payments stuck in `submitted` beyond the verification SLA cutoff. */
export async function listStaleSubmittedOrderPaymentsRepo(
  client: TypedSupabaseClient,
  cutoffIso: string,
  limit = 25
): Promise<StaleSubmittedOrderUtrRow[]> {
  const { data, error } = await client
    .from("payments")
    .select("id, order_id, submitted_utr, utr_submitted_at")
    .eq("status", "submitted")
    .lte("utr_submitted_at", cutoffIso)
    .order("utr_submitted_at", { ascending: true })
    .limit(Math.max(1, Math.min(limit, 50)));

  if (error) {
    throw mapPostgresError(error, "Unable to query stale Manual UPI payments.");
  }

  return data ?? [];
}

/** Lists tiffin subscription UTRs stuck in `payment_submitted` beyond the verification SLA cutoff. */
export async function listStaleSubmittedSubscriptionUtrsRepo(
  client: TypedSupabaseClient,
  cutoffIso: string,
  limit = 25
): Promise<StaleSubmittedSubscriptionUtrRow[]> {
  const { data, error } = await client
    .from("tiffin_subscriptions")
    .select("id, subscription_number, upi_utr, payment_submitted_at")
    .eq("status", "payment_submitted")
    .lte("payment_submitted_at", cutoffIso)
    .order("payment_submitted_at", { ascending: true })
    .limit(Math.max(1, Math.min(limit, 50)));

  if (error) {
    throw mapPostgresError(error, "Unable to query stale subscription UTRs.");
  }

  return data ?? [];
}

/** Counts new user profiles created since `sinceIso` for the daily ops digest. */
export async function countNewProfilesSinceRepo(
  client: TypedSupabaseClient,
  sinceIso: string
): Promise<number> {
  const { count, error } = await client
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .gte("created_at", sinceIso);

  if (error) {
    throw mapPostgresError(error, "Unable to count recent user registrations.");
  }

  return count ?? 0;
}

/** Counts permanently failed `notification_outbox` rows for the daily ops digest. */
export async function countFailedOutboxJobsRepo(client: TypedSupabaseClient): Promise<number> {
  const { count, error } = await client
    .from("notification_outbox")
    .select("id", { count: "exact", head: true })
    .eq("status", "failed");

  if (error) {
    throw mapPostgresError(error, "Unable to count failed notification outbox jobs.");
  }

  return count ?? 0;
}
