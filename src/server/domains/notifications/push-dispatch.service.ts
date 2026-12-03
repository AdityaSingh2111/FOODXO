// src/server/domains/notifications/push-dispatch.service.ts
// Server-side VAPID push fan-out, stale 404/410 endpoint deactivation, and subscription lifecycle.
import "server-only";

import {
  isVapidPushConfigured,
  sendWebPushToSubscription,
} from "@/server/adapters/notifications/web-push.adapter";
import { authorize } from "@/server/auth/authorize";
import {
  countActivePushSubscriptionsForUser,
  deactivatePushSubscriptionByEndpoint,
  getNotificationPreferencesByUserId,
  listActivePushSubscriptionsForUser,
  upsertNotificationPreferences,
  upsertUserPushSubscription,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";

import type { NotificationCategory } from "@/lib/domain/notifications.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface DeliverWebPushInput {
  readonly userId: string;
  readonly category: NotificationCategory;
  readonly title: string;
  readonly body: string;
  readonly actionUrl?: string | null | undefined;
  readonly tag?: string | undefined;
  readonly bypassPreferenceGate?: boolean | undefined;
}

export interface DeliverWebPushSummary {
  readonly sentCount: number;
  readonly deactivatedCount: number;
  readonly skippedReason?: string;
}

function isPushAllowedByPrefs(
  category: NotificationCategory,
  prefs: Awaited<ReturnType<typeof getNotificationPreferencesByUserId>>
): boolean {
  if (!prefs || !prefs.push_enabled) return false;
  if (category === "marketing" && !prefs.marketing_opt_in) return false;
  if (category === "order" && !prefs.order_updates) return false;
  if (category === "subscription" && !prefs.subscription_updates) return false;
  return true;
}

/** Delivers Web Push notifications concurrently to active devices and deactivates 404/410 endpoints. */
export async function deliverWebPushForNotification(
  input: DeliverWebPushInput,
  options?: { readonly serviceClient?: TypedSupabaseClient | undefined }
): Promise<DeliverWebPushSummary> {
  if (!isVapidPushConfigured()) {
    return { sentCount: 0, deactivatedCount: 0, skippedReason: "vapid_unconfigured" };
  }

  const db = options?.serviceClient ?? createServiceRoleClient();
  if (!input.bypassPreferenceGate) {
    const prefs = await getNotificationPreferencesByUserId(db, input.userId);
    if (!isPushAllowedByPrefs(input.category, prefs)) {
      return { sentCount: 0, deactivatedCount: 0, skippedReason: "push_opted_out" };
    }
  }

  const devices = await listActivePushSubscriptionsForUser(db, input.userId);
  if (devices.length === 0) {
    return { sentCount: 0, deactivatedCount: 0, skippedReason: "no_active_devices" };
  }

  const urgent = input.category === "order" || input.category === "payment";
  const outcomes = await Promise.allSettled(
    devices.map(async (device) => {
      const res = await sendWebPushToSubscription(
        { endpoint: device.endpoint, p256dh: device.p256dh, auth: device.auth },
        {
          title: input.title,
          body: input.body,
          actionUrl: input.actionUrl,
          tag: input.tag,
          urgent,
        }
      );
      if (res.expired) {
        await deactivatePushSubscriptionByEndpoint(db, device.endpoint);
      }
      return res;
    })
  );

  let sentCount = 0;
  let deactivatedCount = 0;
  for (const outcome of outcomes) {
    if (outcome.status === "fulfilled") {
      if (outcome.value.delivered) sentCount += 1;
      if (outcome.value.expired) deactivatedCount += 1;
    }
  }

  return { sentCount, deactivatedCount };
}

/** Registers a verified browser/PWA push endpoint for the caller and enables `push_enabled`. */
export async function saveCallerPushSubscription(
  input: {
    readonly endpoint: string;
    readonly p256dh: string;
    readonly auth: string;
    readonly userAgent?: string | null | undefined;
  },
  client?: TypedSupabaseClient
): Promise<void> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });

  await upsertUserPushSubscription(db, {
    userId: actor.userId,
    endpoint: input.endpoint,
    p256dh: input.p256dh,
    auth: input.auth,
    userAgent: input.userAgent,
  });

  await upsertNotificationPreferences(db, actor.userId, { pushEnabled: true });
}

/** Deactivates caller's device push endpoint and disables `push_enabled` if zero devices remain. */
export async function removeCallerPushSubscription(
  endpoint: string,
  client?: TypedSupabaseClient
): Promise<{ readonly remainingDevices: number }> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });

  await deactivatePushSubscriptionByEndpoint(db, endpoint, actor.userId);
  const remaining = await countActivePushSubscriptionsForUser(db, actor.userId);
  if (remaining === 0) {
    await upsertNotificationPreferences(db, actor.userId, { pushEnabled: false });
  }

  return { remainingDevices: remaining };
}
