// src/server/data/repositories/push-subscriptions.repo.ts
// Typed repository for push_subscriptions device endpoints and notification_preferences updates.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface UpsertPushSubscriptionInput {
  readonly userId: string;
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
  readonly userAgent?: string | null | undefined;
}

export interface UpsertNotificationPreferencesInput {
  readonly inAppEnabled?: boolean | undefined;
  readonly emailEnabled?: boolean | undefined;
  readonly pushEnabled?: boolean | undefined;
  readonly orderUpdates?: boolean | undefined;
  readonly subscriptionUpdates?: boolean | undefined;
  readonly marketingOptIn?: boolean | undefined;
}

/** Registers or refreshes a browser/PWA push endpoint as active for `userId`. */
export async function upsertUserPushSubscription(
  client: TypedSupabaseClient,
  input: UpsertPushSubscriptionInput
): Promise<Tables<"push_subscriptions">> {
  const { data, error } = await client
    .from("push_subscriptions")
    .upsert(
      {
        user_id: input.userId,
        endpoint: input.endpoint,
        p256dh: input.p256dh,
        auth: input.auth,
        user_agent: input.userAgent?.slice(0, 250) ?? null,
        is_active: true,
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: "endpoint" }
    )
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to save push notification subscription.");
  }

  return data;
}

/** Marks an endpoint inactive immediately (e.g., on browser opt-out or 404/410 push response). */
export async function deactivatePushSubscriptionByEndpoint(
  client: TypedSupabaseClient,
  endpoint: string,
  ownerUserId?: string
): Promise<void> {
  let query = client
    .from("push_subscriptions")
    .update({ is_active: false })
    .eq("endpoint", endpoint);

  if (ownerUserId) {
    query = query.eq("user_id", ownerUserId);
  }

  const { error } = await query;
  if (error) {
    throw mapPostgresError(error, "Unable to remove push notification subscription.");
  }
}

/** Lists active push subscription devices owned by `userId`. */
export async function listActivePushSubscriptionsForUser(
  client: TypedSupabaseClient,
  userId: string
): Promise<Tables<"push_subscriptions">[]> {
  const { data, error } = await client
    .from("push_subscriptions")
    .select("*")
    .eq("user_id", userId)
    .eq("is_active", true)
    .order("last_seen_at", { ascending: false })
    .limit(10);

  if (error) {
    throw mapPostgresError(error, "Unable to load registered push devices.");
  }

  return data ?? [];
}

/** Counts active push devices registered for `userId` using the partial active index. */
export async function countActivePushSubscriptionsForUser(
  client: TypedSupabaseClient,
  userId: string
): Promise<number> {
  const { count, error } = await client
    .from("push_subscriptions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("is_active", true);

  if (error) {
    throw mapPostgresError(error, "Unable to count registered push devices.");
  }

  return count ?? 0;
}

/** Upserts caller's `notification_preferences` row without resetting unspecified fields to defaults. */
export async function upsertNotificationPreferences(
  client: TypedSupabaseClient,
  userId: string,
  patch: UpsertNotificationPreferencesInput
): Promise<Tables<"notification_preferences">> {
  const { data, error } = await client
    .from("notification_preferences")
    .upsert(
      {
        user_id: userId,
        ...(patch.inAppEnabled !== undefined ? { in_app_enabled: patch.inAppEnabled } : {}),
        ...(patch.emailEnabled !== undefined ? { email_enabled: patch.emailEnabled } : {}),
        ...(patch.pushEnabled !== undefined ? { push_enabled: patch.pushEnabled } : {}),
        ...(patch.orderUpdates !== undefined ? { order_updates: patch.orderUpdates } : {}),
        ...(patch.subscriptionUpdates !== undefined
          ? { subscription_updates: patch.subscriptionUpdates }
          : {}),
        ...(patch.marketingOptIn !== undefined ? { marketing_opt_in: patch.marketingOptIn } : {}),
      },
      { onConflict: "user_id" }
    )
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to save notification preferences.");
  }

  return data;
}
