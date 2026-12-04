// src/server/data/repositories/operations.repo.ts
// Thin typed repository for runtime_configs, notification_outbox, and audit_logs.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Json, Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface UpsertRuntimeConfigInput {
  readonly key: string;
  readonly value: NonNullable<Json>;
  readonly isPublic?: boolean | undefined;
  readonly updatedBy: string;
  readonly changeReason?: string | undefined;
  /** Optional privileged client for appending an explicit audit_logs entry alongside config upsert. */
  readonly auditClient?: TypedSupabaseClient | undefined;
}

export interface InsertAuditLogInput {
  readonly actorId: string | null;
  readonly actorRole: string;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly metadata?: NonNullable<Json> | undefined;
  readonly ipAddress?: string | null | undefined;
}

/**
 * Lists runtime configuration entries marked safe for public unauthenticated reads.
 */
export async function getPublicRuntimeConfigs(
  client: TypedSupabaseClient
): Promise<Tables<"runtime_configs">[]> {
  const { data, error } = await client
    .from("runtime_configs")
    .select("key, value, is_public, updated_at, updated_by")
    .eq("is_public", true)
    .order("key", { ascending: true });

  if (error) {
    throw mapPostgresError(error, "Unable to fetch public runtime configurations.");
  }

  return data ?? [];
}

/**
 * Lists all runtime configuration entries (admin aal2 or service role required by RLS).
 */
export async function getAllRuntimeConfigs(
  client: TypedSupabaseClient
): Promise<Tables<"runtime_configs">[]> {
  const { data, error } = await client
    .from("runtime_configs")
    .select("*")
    .order("key", { ascending: true });

  if (error) {
    throw mapPostgresError(error, "Unable to fetch runtime configurations.");
  }

  return data ?? [];
}

/**
 * Upserts a centralised `runtime_configs` entry (DB trigger snapshots `runtime_config_versions`)
 * and optionally appends an `audit_logs` record when an `auditClient` is supplied.
 */
export async function upsertRuntimeConfig(
  client: TypedSupabaseClient,
  input: UpsertRuntimeConfigInput
): Promise<Tables<"runtime_configs">> {
  const { data, error } = await client
    .from("runtime_configs")
    .upsert(
      {
        key: input.key,
        value: input.value,
        updated_by: input.updatedBy,
        ...(input.isPublic !== undefined ? { is_public: input.isPublic } : {}),
      },
      { onConflict: "key" }
    )
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to update runtime configuration.");
  }

  if (input.auditClient) {
    await insertAuditLog(input.auditClient, {
      actorId: input.updatedBy,
      actorRole: "admin",
      action: "runtime_config.upserted",
      entityType: "runtime_configs",
      entityId: input.key,
      metadata: {
        isPublic: data.is_public,
        ...(input.changeReason ? { changeReason: input.changeReason } : {}),
      },
    });
  }

  return data;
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
 * Marks a claimed outbox notification as delivered (`status = 'sent'`).
 */
export async function markOutboxNotificationSent(
  client: TypedSupabaseClient,
  notificationId: string
): Promise<void> {
  const { error } = await client
    .from("notification_outbox")
    .update({
      status: "sent",
      sent_at: new Date().toISOString(),
      last_error: null,
    })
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
 * Appends an immutable entry to `audit_logs` (requires service-role client due to append-only RLS).
 */
export async function insertAuditLog(
  client: TypedSupabaseClient,
  input: InsertAuditLogInput
): Promise<Tables<"audit_logs">> {
  const { data, error } = await client
    .from("audit_logs")
    .insert({
      actor_id: input.actorId,
      actor_role: input.actorRole,
      action: input.action,
      entity_type: input.entityType,
      entity_id: input.entityId,
      ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
      ...(input.ipAddress !== undefined ? { ip_address: input.ipAddress } : {}),
    })
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to write audit log entry.");
  }

  return data;
}
