// src/server/domains/identity/settings.service.ts
// Authenticated user settings snapshot, notification preferences, and test Web Push trigger.
import "server-only";

import { z } from "zod";

import { brandConfig } from "@/config/brand";
import { getClientEnv } from "@/config/env.client";
import { routes } from "@/config/routes";
import { AppError } from "@/lib/errors/app-error";
import { isVapidPushConfigured } from "@/server/adapters/notifications/web-push.adapter";
import { authorize } from "@/server/auth/authorize";
import {
  countActivePushSubscriptionsForUser,
  getNotificationPreferencesByUserId,
  getProfileById,
  upsertNotificationPreferences,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { deliverWebPushForNotification } from "@/server/domains/notifications/push-dispatch.service";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type {
  NotificationPreferenceView,
  SettingsSnapshotView,
} from "@/lib/domain/notifications.types";
import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type { SettingsSnapshotView };

const preferencesUpdateSchema = z.object({
  inAppEnabled: z.boolean(),
  emailEnabled: z.boolean(),
  pushEnabled: z.boolean(),
  orderUpdates: z.boolean(),
  subscriptionUpdates: z.boolean(),
  marketingOptIn: z.boolean(),
});

function mapPrefs(
  userId: string,
  row: Tables<"notification_preferences"> | null
): NotificationPreferenceView {
  return {
    userId,
    inAppEnabled: row ? row.in_app_enabled : true,
    emailEnabled: row ? row.email_enabled : true,
    pushEnabled: row ? row.push_enabled : false,
    orderUpdates: row ? row.order_updates : true,
    subscriptionUpdates: row ? row.subscription_updates : true,
    marketingOptIn: row ? row.marketing_opt_in : false,
  };
}

/** Loads caller's `/settings` state including preferences, active push devices, MFA status, and DPDP flags. */
export async function getSettingsSnapshot(
  client?: TypedSupabaseClient
): Promise<SettingsSnapshotView> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });

  const [userRes, factorsRes, profile, prefs, pushCount] = await Promise.all([
    db.auth.getUser(),
    db.auth.mfa.listFactors().catch(() => ({ data: null })),
    getProfileById(db, actor.userId).catch((err: unknown) => {
      process.stderr.write(
        `[settings] profile read warning code=${err instanceof AppError ? err.code : "ERR"}\n`
      );
      return null;
    }),
    getNotificationPreferencesByUserId(db, actor.userId).catch((err: unknown) => {
      process.stderr.write(
        `[settings] preferences read warning code=${err instanceof AppError ? err.code : "ERR"}\n`
      );
      return null;
    }),
    countActivePushSubscriptionsForUser(db, actor.userId).catch((err: unknown) => {
      process.stderr.write(
        `[settings] push subscriptions read warning code=${err instanceof AppError ? err.code : "ERR"}\n`
      );
      return 0;
    }),
  ]);

  const factors = factorsRes.data;
  const mfaEnrolled = Boolean(
    factors?.totp?.some((f) => f.status === "verified") ||
    factors?.all?.some((f) => f.factor_type === "totp" && f.status === "verified")
  );

  return {
    userId: actor.userId,
    email: userRes.data.user?.email ?? null,
    fullName: profile?.full_name ?? actor.fullName,
    phoneE164: profile?.phone_e164 ?? null,
    isChef: actor.roles.includes("chef"),
    isAal2: actor.aal === "aal2",
    mfaEnrolled,
    vapidPublicKey: getClientEnv().NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null,
    activePushDevices: pushCount,
    deletionRequestedAt: profile?.deletion_requested_at ?? null,
    deletionReason: profile?.deletion_reason ?? null,
    preferences: mapPrefs(actor.userId, prefs),
  };
}

/** Validates and updates the authenticated caller's notification delivery preferences. */
export async function updateCallerNotificationPreferences(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<NotificationPreferenceView> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const parsed = preferencesUpdateSchema.parse(input);
  const updated = await upsertNotificationPreferences(db, actor.userId, parsed);
  return mapPrefs(actor.userId, updated);
}

/** Rate-limited live test Web Push trigger letting users verify device sound & vibration. */
export async function sendCallerTestPush(
  client?: TypedSupabaseClient
): Promise<{ readonly sentCount: number }> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  await enforceActionRateLimit(
    { key: `push:test:user:${actor.userId}`, limit: 5, windowSeconds: 900 },
    "Too many test push notifications sent recently. Try again in a few minutes."
  );

  if (!isVapidPushConfigured()) {
    throw new AppError("CONFLICT", "Web Push delivery is not configured on this server yet.");
  }

  const deviceCount = await countActivePushSubscriptionsForUser(db, actor.userId);
  if (deviceCount === 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Enable push notifications on this device before testing."
    );
  }

  const summary = await deliverWebPushForNotification(
    {
      userId: actor.userId,
      category: "system",
      title: `${brandConfig.name} Push Alerts Active`,
      body: "You will now receive instant order, tiffin, and payment updates on this device.",
      actionUrl: routes.customer.settings,
      tag: "test-push",
      bypassPreferenceGate: true,
    },
    { serviceClient: db }
  );

  if (summary.sentCount === 0) {
    throw new AppError(
      "CONFLICT",
      "Registered push endpoint expired or could not be reached. Please re-enable push on this device."
    );
  }
  return { sentCount: summary.sentCount };
}
