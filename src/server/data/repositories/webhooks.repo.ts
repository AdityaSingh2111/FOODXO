// src/server/data/repositories/webhooks.repo.ts
// Service-role webhook idempotency ledger and AAL2 admin failed-webhook inspection queries.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Json, Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface ClaimWebhookEventResult {
  readonly row: Tables<"webhook_events">;
  readonly alreadyProcessed: boolean;
}

const STALE_WEBHOOK_LEASE_MS = 60_000;

function isStaleReceivedLease(row: Tables<"webhook_events">, nowMs = Date.now()): boolean {
  const touchedIso = row.updated_at ?? row.created_at;
  if (!touchedIso) return false;
  const touchedMs = Date.parse(touchedIso);
  return !Number.isNaN(touchedMs) && nowMs - touchedMs >= STALE_WEBHOOK_LEASE_MS;
}

/**
 * Inserts or atomically CAS-claims an existing `webhook_events` entry by `(provider, event_id)`,
 * returning `alreadyProcessed: true` when already finalized, actively claimed within lease, or CAS-lost.
 */
export async function claimOrReadWebhookEvent(
  client: TypedSupabaseClient,
  input: {
    readonly provider: string;
    readonly externalEventId: string;
    readonly eventType: string;
    readonly payload: NonNullable<Json>;
  }
): Promise<ClaimWebhookEventResult> {
  const { data: existing, error: selErr } = await client
    .from("webhook_events")
    .select("*")
    .eq("provider", input.provider)
    .eq("event_id", input.externalEventId)
    .maybeSingle();

  if (selErr) throw mapPostgresError(selErr, "Unable to inspect webhook event log.");

  if (existing) {
    const finalized = existing.status === "processed" || existing.status === "ignored";
    const inActiveLease = existing.status === "received" && !isStaleReceivedLease(existing);
    if (finalized || inActiveLease) {
      return { row: existing, alreadyProcessed: true };
    }

    const { data: updated, error: updErr } = await client
      .from("webhook_events")
      .update({
        attempt_count: existing.attempt_count + 1,
        status: "received",
        error_message: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
      .eq("status", existing.status)
      .eq("attempt_count", existing.attempt_count)
      .select("*")
      .maybeSingle();

    if (updErr) throw mapPostgresError(updErr, "Unable to claim webhook retry attempt.");
    if (!updated) {
      return { row: existing, alreadyProcessed: true };
    }
    return { row: updated, alreadyProcessed: false };
  }

  const { data: inserted, error: insErr } = await client
    .from("webhook_events")
    .insert({
      provider: input.provider,
      event_id: input.externalEventId,
      external_event_id: input.externalEventId,
      event_type: input.eventType,
      payload: input.payload,
      status: "received",
      attempt_count: 1,
    })
    .select("*")
    .single();

  if (insErr) {
    if (insErr.code === "23505") {
      const { data: raced } = await client
        .from("webhook_events")
        .select("*")
        .eq("provider", input.provider)
        .eq("event_id", input.externalEventId)
        .maybeSingle();
      if (raced) {
        return {
          row: raced,
          alreadyProcessed:
            raced.status === "processed" ||
            raced.status === "ignored" ||
            (raced.status === "received" && !isStaleReceivedLease(raced)),
        };
      }
    }
    throw mapPostgresError(insErr, "Unable to record incoming webhook event.");
  }

  return { row: inserted, alreadyProcessed: false };
}

/** Updates a `webhook_events` row status (`processed`, `ignored`, or `failed` with message). */
export async function markWebhookEventStatus(
  client: TypedSupabaseClient,
  input: {
    readonly webhookId: string;
    readonly status: "processed" | "ignored" | "failed";
    readonly errorMessage?: string | null | undefined;
  }
): Promise<void> {
  const { error } = await client
    .from("webhook_events")
    .update({
      status: input.status,
      processed_at: input.status === "failed" ? null : new Date().toISOString(),
      error_message: input.errorMessage ? input.errorMessage.trim().slice(0, 400) : null,
    })
    .eq("id", input.webhookId);

  if (error) throw mapPostgresError(error, "Unable to update webhook event status.");
}

/** Lists failed inbound webhooks newest-first for the AAL2 `/admin` ops console (zero secrets). */
export async function listFailedWebhookEvents(
  client: TypedSupabaseClient,
  limit = 10
): Promise<
  Array<
    Pick<
      Tables<"webhook_events">,
      | "id"
      | "provider"
      | "event_type"
      | "external_event_id"
      | "error_message"
      | "attempt_count"
      | "created_at"
    >
  >
> {
  const { data, error } = await client
    .from("webhook_events")
    .select("id, provider, event_type, external_event_id, error_message, attempt_count, created_at")
    .eq("status", "failed")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw mapPostgresError(error, "Unable to load failed webhook events.");
  return data ?? [];
}
