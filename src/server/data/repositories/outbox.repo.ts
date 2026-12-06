// src/server/data/repositories/outbox.repo.ts
// Typed repository functions for claiming and updating notification_outbox delivery states.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Tables, TablesUpdate } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

function isMissingColumnError(error: {
  readonly code?: string;
  readonly message?: string;
}): boolean {
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    Boolean(error.message?.includes("provider_message_id"))
  );
}

/**
 * Queries due pending, retry, or failed notification_outbox entries ready for dispatch.
 */
export async function getPendingOutboxNotifications(
  client: TypedSupabaseClient,
  limit = 50
): Promise<Tables<"notification_outbox">[]> {
  const nowIso = new Date().toISOString();
  const { data, error } = await client
    .from("notification_outbox")
    .select("*")
    .in("status", ["pending", "retry", "failed"])
    .lte("next_attempt_at", nowIso)
    .order("next_attempt_at", { ascending: true })
    .limit(limit);

  if (error) {
    throw mapPostgresError(error, "Unable to fetch pending outbox notifications.");
  }

  return data ?? [];
}

/**
 * Atomically claims due `notification_outbox` rows using `rpc_claim_outbox_notifications`
 * (`FOR UPDATE SKIP LOCKED`, incrementing `attempts` and marking `status = 'processing'`).
 */
export async function claimOutboxNotifications(
  client: TypedSupabaseClient,
  batchLimit = 25
): Promise<Tables<"notification_outbox">[]> {
  const { data, error } = await client.rpc("rpc_claim_outbox_notifications", {
    p_batch_limit: batchLimit,
  });

  if (error) {
    throw mapPostgresError(error, "Unable to claim pending outbox notifications.");
  }

  return data ?? [];
}

/**
 * Marks a claimed outbox notification as delivered (`status = 'sent'`), persisting optional
 * `provider_message_id` when the schema column is present.
 */
export async function markOutboxNotificationSent(
  client: TypedSupabaseClient,
  notificationId: string,
  providerMessageId?: string
): Promise<void> {
  const sentAt = new Date().toISOString();
  const cleanProviderId = providerMessageId?.trim();
  const baseUpdate: TablesUpdate<"notification_outbox"> = {
    status: "sent",
    sent_at: sentAt,
    last_error: null,
  };

  if (cleanProviderId) {
    // Safe: `provider_message_id` is added in PROMPT 34-MAIL-B; falls back cleanly if column is absent.
    const extendedUpdate = {
      ...baseUpdate,
      provider_message_id: cleanProviderId.slice(0, 200),
    } as TablesUpdate<"notification_outbox">;

    const { error } = await client
      .from("notification_outbox")
      .update(extendedUpdate)
      .eq("id", notificationId);

    if (!error) {
      return;
    }
    if (!isMissingColumnError(error)) {
      throw mapPostgresError(error, "Unable to update sent outbox notification.");
    }
  }

  const { error } = await client
    .from("notification_outbox")
    .update(baseUpdate)
    .eq("id", notificationId);

  if (error) {
    throw mapPostgresError(error, "Unable to update sent outbox notification.");
  }
}

/**
 * Schedules a claimed outbox notification for retry (`status = 'retry'`) with backoff timestamp.
 */
export async function markOutboxNotificationRetry(
  client: TypedSupabaseClient,
  notificationId: string,
  nextAttemptAtIso: string,
  errorMessage: string
): Promise<void> {
  const { error } = await client
    .from("notification_outbox")
    .update({
      status: "retry",
      next_attempt_at: nextAttemptAtIso,
      last_error: errorMessage.slice(0, 500),
    })
    .eq("id", notificationId);

  if (error) {
    throw mapPostgresError(error, "Unable to schedule outbox notification retry.");
  }
}

/**
 * Marks a claimed outbox notification as permanently failed (`status = 'failed'`).
 */
export async function markOutboxNotificationFailed(
  client: TypedSupabaseClient,
  notificationId: string,
  errorMessage: string
): Promise<void> {
  const { error } = await client
    .from("notification_outbox")
    .update({
      status: "failed",
      last_error: errorMessage.slice(0, 500),
    })
    .eq("id", notificationId);

  if (error) {
    throw mapPostgresError(error, "Unable to mark outbox notification as failed.");
  }
}

/**
 * Resets a permanently failed or dead-letter outbox entry back to `pending` for immediate replay.
 */
export async function resetFailedOutboxNotificationRepo(
  client: TypedSupabaseClient,
  notificationId: string
): Promise<Tables<"notification_outbox"> | null> {
  const { data, error } = await client
    .from("notification_outbox")
    .update({
      status: "pending",
      attempts: 0,
      next_attempt_at: new Date().toISOString(),
      last_error: null,
    })
    .eq("id", notificationId)
    .in("status", ["failed", "dead_letter"])
    .select("*")
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to requeue failed notification.");
  }

  return data ?? null;
}
