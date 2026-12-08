// src/server/data/repositories/notifications.repo.ts
// Typed repository for user notifications, preferences, admin recipient lookup, and email outbox enqueueing.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Json, Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type NotificationSummaryRow = Pick<
  Tables<"notifications">,
  "id" | "category" | "title" | "body" | "action_url" | "read_at" | "created_at"
>;

export interface UpsertNotificationInput {
  readonly userId: string;
  readonly category: string;
  readonly title: string;
  readonly body: string;
  readonly actionUrl: string | null;
  readonly dedupeKey: string | null;
  readonly metadata: Readonly<Record<string, unknown>>;
}

export interface EnqueueEmailOutboxInput {
  readonly recipientUserId: string;
  readonly templateKey: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly idempotencyKey: string;
}

/** Reads notification preferences for `userId`, or `null` when defaults apply. */
export async function getNotificationPreferencesByUserId(
  client: TypedSupabaseClient,
  userId: string
): Promise<Tables<"notification_preferences"> | null> {
  const { data, error } = await client
    .from("notification_preferences")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to read notification preferences.");
  }

  return data;
}

/** Inserts or ignores a deduplicated in-app notification row (`uq_notifications_user_dedupe`). */
export async function upsertInAppNotification(
  client: TypedSupabaseClient,
  input: UpsertNotificationInput
): Promise<Tables<"notifications"> | null> {
  const rowPayload = {
    user_id: input.userId,
    category: input.category,
    title: input.title,
    body: input.body,
    action_url: input.actionUrl,
    dedupe_key: input.dedupeKey,
    metadata: input.metadata as Json,
  };

  if (input.dedupeKey) {
    const { data, error } = await client
      .from("notifications")
      .upsert(rowPayload, { onConflict: "user_id,dedupe_key", ignoreDuplicates: true })
      .select("*")
      .maybeSingle();

    if (error) {
      throw mapPostgresError(error, "Unable to record in-app notification.");
    }
    return data;
  }

  const { data, error } = await client
    .from("notifications")
    .insert(rowPayload)
    .select("*")
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to record in-app notification.");
  }

  return data;
}

/** Atomically claims a `(user_id, dedupe_key)` Web Push dispatch slot once; returns `false` on duplicate. */
export async function claimPushDispatchDedupe(
  client: TypedSupabaseClient,
  userId: string,
  dedupeKey: string
): Promise<boolean> {
  const { data, error } = await client
    .from("push_dispatch_dedupes")
    .upsert(
      { user_id: userId, dedupe_key: dedupeKey },
      { onConflict: "user_id,dedupe_key", ignoreDuplicates: true }
    )
    .select("dedupe_key")
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to claim Web Push deduplication slot.");
  }

  return data !== null;
}

/** Enqueues an idempotent transactional email job into `notification_outbox`. */
export async function enqueueEmailOutboxJob(
  client: TypedSupabaseClient,
  input: EnqueueEmailOutboxInput
): Promise<void> {
  const { error } = await client.from("notification_outbox").upsert(
    {
      channel: "email",
      recipient: input.recipientUserId,
      template_key: input.templateKey,
      payload: input.payload as NonNullable<Json>,
      idempotency_key: input.idempotencyKey,
    },
    { onConflict: "idempotency_key", ignoreDuplicates: true }
  );

  if (error) {
    throw mapPostgresError(error, "Unable to enqueue email notification.");
  }
}

/** Lists notifications owned by `userId`, newest-first, optionally restricted to unread items. */
export async function listUserNotifications(
  client: TypedSupabaseClient,
  userId: string,
  options?: { readonly limit?: number | undefined; readonly unreadOnly?: boolean | undefined }
): Promise<NotificationSummaryRow[]> {
  const limit = Math.max(1, Math.min(options?.limit ?? 30, 100));
  let query = client
    .from("notifications")
    .select("id, category, title, body, action_url, read_at, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (options?.unreadOnly) {
    query = query.is("read_at", null);
  }

  const { data, error } = await query;
  if (error) {
    throw mapPostgresError(error, "Unable to list notifications.");
  }

  return data ?? [];
}

/** Counts unread notifications for `userId` using the partial unread index. */
export async function countUserUnreadNotifications(
  client: TypedSupabaseClient,
  userId: string
): Promise<number> {
  const { count, error } = await client
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null);

  if (error) {
    throw mapPostgresError(error, "Unable to count unread notifications.");
  }

  return count ?? 0;
}

/** Marks a single owned notification read via `mark_notification_read` RPC. */
export async function markNotificationReadRpc(
  client: TypedSupabaseClient,
  notificationId: string
): Promise<Tables<"notifications">> {
  const { data, error } = await client.rpc("mark_notification_read", {
    p_notification_id: notificationId,
  });

  if (error) {
    throw mapPostgresError(error, "Unable to mark notification read.");
  }

  return data;
}

/** Marks all unread notifications belonging to the active caller as read. */
export async function markAllNotificationsReadRpc(client: TypedSupabaseClient): Promise<number> {
  const { data, error } = await client.rpc("mark_all_notifications_read");

  if (error) {
    throw mapPostgresError(error, "Unable to mark all notifications read.");
  }

  return typeof data === "number" ? data : 0;
}

/** Resolves all active user IDs holding a non-revoked `'admin'` role. */
export async function listActiveAdminUserIds(client: TypedSupabaseClient): Promise<string[]> {
  const { data: roleRows, error: roleError } = await client
    .from("user_roles")
    .select("profile_id")
    .eq("role", "admin")
    .is("revoked_at", null);

  if (roleError) {
    throw mapPostgresError(roleError, "Unable to resolve admin recipients.");
  }

  const candidateIds = [...new Set((roleRows ?? []).map((row) => row.profile_id))];
  if (candidateIds.length === 0) return [];

  const { data: profiles, error: profileError } = await client
    .from("profiles")
    .select("id")
    .in("id", candidateIds)
    .eq("is_active", true);

  if (profileError) {
    throw mapPostgresError(profileError, "Unable to filter active admin profiles.");
  }

  return (profiles ?? []).map((row) => row.id);
}
