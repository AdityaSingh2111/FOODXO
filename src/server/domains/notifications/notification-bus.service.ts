// src/server/domains/notifications/notification-bus.service.ts
// Central notification event bus: preference gating, in-app persistence, outbox email queueing, and inbox APIs.
import "server-only";

import { getServerEnv } from "@/config/env.server";
import { sanitizeInternalActionUrl } from "@/lib/domain/notifications.types";
import { uuidSchema } from "@/lib/validation";
import { sendTelegramMessage } from "@/server/adapters/notifications/telegram.adapter";
import { buildTelegramMessage } from "@/server/adapters/notifications/templates";
import { isVapidPushConfigured } from "@/server/adapters/notifications/web-push.adapter";
import { authorize } from "@/server/auth/authorize";
import {
  claimPushDispatchDedupe,
  countUserUnreadNotifications,
  enqueueEmailOutboxJob,
  getNotificationPreferencesByUserId,
  listActiveAdminUserIds,
  listUserNotifications,
  markAllNotificationsReadRpc,
  markNotificationReadRpc,
  upsertInAppNotification,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { scheduleAfterTask, scheduleOutboxFlush } from "@/server/domains/notifications/after-flush";
import {
  mapNotificationRow,
  normalizeOutboxKey,
  resolveCategoryAllowed,
} from "@/server/domains/notifications/notification-bus.helpers";

import type {
  AdminAlertInput,
  AdminAlertSeverity,
  DispatchNotificationInput,
  NotificationInboxSummary,
  NotificationItemView,
} from "@/lib/domain/notifications.types";
import type { AuthorizedActor } from "@/server/auth/authorize";
import type { Json } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface DispatchNotificationResult {
  readonly inAppWritten: boolean;
  readonly emailQueued: boolean;
  readonly pushScheduled?: boolean | undefined;
  readonly skippedReason?: string;
}

export interface DispatchOptions {
  readonly serviceClient?: TypedSupabaseClient | undefined;
}

/**
 * Persists a deduplicated in-app alert, respects notification preferences (unless
 * `mandatoryTransactional` applies to a non-marketing receipt), queues a durable email job,
 * and schedules non-blocking `after()` flushing.
 */
export async function dispatchNotification(
  input: DispatchNotificationInput,
  options?: DispatchOptions
): Promise<DispatchNotificationResult> {
  const db = options?.serviceClient ?? createServiceRoleClient();
  const prefs = await getNotificationPreferencesByUserId(db, input.userId);
  const isMandatory = input.mandatoryTransactional === true && input.category !== "marketing";
  const gate = resolveCategoryAllowed(input.category, prefs, isMandatory);

  if (!gate.allowed) {
    return {
      inAppWritten: false,
      emailQueued: false,
      ...(gate.reason ? { skippedReason: gate.reason } : {}),
    };
  }

  const safeActionUrl = sanitizeInternalActionUrl(input.actionUrl);
  const normalizedDedupe = input.dedupeKey.trim().slice(0, 160) || null;
  const allowInApp = isMandatory ? true : prefs ? prefs.in_app_enabled : true;
  const allowEmail = isMandatory ? true : prefs ? prefs.email_enabled : true;
  const allowPush = prefs ? prefs.push_enabled : false;
  const safeTitle = input.title.trim().slice(0, 160);
  const safeBody = input.body.trim().slice(0, 600);

  let inAppWritten = false;
  if (allowInApp) {
    const inserted = await upsertInAppNotification(db, {
      userId: input.userId,
      category: input.category,
      title: safeTitle,
      body: safeBody,
      actionUrl: safeActionUrl,
      dedupeKey: normalizedDedupe,
      metadata: input.metadata ?? {},
    });
    inAppWritten = inserted !== null;
  }

  let pushScheduled = false;
  const shouldEvaluatePush =
    allowPush &&
    normalizedDedupe !== null &&
    isVapidPushConfigured() &&
    (!allowInApp || inAppWritten);

  if (shouldEvaluatePush) {
    // Claim atomically before scheduling after() so overlapping cron/webhook runs never double-push.
    const claimedPush = await claimPushDispatchDedupe(db, input.userId, normalizedDedupe);
    if (claimedPush) {
      pushScheduled = true;
      scheduleAfterTask(async () => {
        const { deliverWebPushForNotification } =
          await import("@/server/domains/notifications/push-dispatch.service");
        await deliverWebPushForNotification(
          {
            userId: input.userId,
            category: input.category,
            title: safeTitle,
            body: safeBody,
            actionUrl: safeActionUrl,
            tag: normalizedDedupe,
            bypassPreferenceGate: true,
          },
          { serviceClient: db }
        );
      });
    }
  }

  let emailQueued = false;
  if (allowEmail && input.sendEmail && input.emailTemplateKey) {
    await enqueueEmailOutboxJob(db, {
      recipientUserId: input.userId,
      templateKey: input.emailTemplateKey,
      idempotencyKey: normalizeOutboxKey(input.dedupeKey, input.emailIdempotencyKey),
      payload: {
        ...(input.emailPayload ?? input.metadata ?? {}),
        title: safeTitle,
        body: safeBody,
        ...(safeActionUrl ? { action_url: safeActionUrl } : {}),
      },
    });
    emailQueued = true;
    if (!input.skipOutboxFlush) {
      scheduleOutboxFlush(db);
    }
  }

  return {
    inAppWritten,
    emailQueued,
    ...(pushScheduled ? { pushScheduled: true } : {}),
  };
}

/** Best-effort non-blocking wrapper guaranteeing notification issues never break domain transactions. */
export async function tryDispatchNotification(
  input: DispatchNotificationInput,
  options?: DispatchOptions
): Promise<DispatchNotificationResult> {
  try {
    const serviceClient = options?.serviceClient ?? createServiceRoleClient();
    return await dispatchNotification(input, { serviceClient });
  } catch {
    return { inAppWritten: false, emailQueued: false, skippedReason: "non_blocking_error" };
  }
}

function sendAdminOpsTelegramBestEffort(input: {
  readonly title: string;
  readonly body: string;
  readonly actionUrl?: string | null | undefined;
  readonly severity: AdminAlertSeverity;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}): void {
  const chatId = getServerEnv().TELEGRAM_ADMIN_CHAT_ID?.trim();
  if (!chatId) return;

  const safeActionUrl = sanitizeInternalActionUrl(input.actionUrl);
  const telegramPayload: Record<string, unknown> = {
    ...(input.metadata ?? {}),
    severity: input.severity,
    title: input.title.trim().slice(0, 160),
    body: input.body.trim().slice(0, 600),
    ...(safeActionUrl ? { action_url: safeActionUrl } : {}),
  };

  void sendTelegramMessage({
    chatId,
    text: buildTelegramMessage("admin_ops_alert", telegramPayload as NonNullable<Json>),
  }).catch(() => undefined);
}

/** Fans out an operational alert cleanly to every active non-revoked admin profile. */
export async function dispatchToActiveAdmins(
  input: AdminAlertInput,
  options?: DispatchOptions
): Promise<number> {
  const severity: AdminAlertSeverity = input.severity ?? "info";
  const shouldSendEmail =
    input.sendEmail !== undefined
      ? input.sendEmail
      : severity === "action_required" || severity === "critical";
  const shouldSendTelegram =
    input.sendTelegram !== undefined ? input.sendTelegram : severity === "critical";
  const emailTemplateKey =
    input.emailTemplateKey ?? (shouldSendEmail ? "admin_ops_alert" : undefined);
  const mandatoryTransactional =
    input.mandatoryTransactional !== undefined
      ? input.mandatoryTransactional
      : severity === "critical";

  if (shouldSendTelegram) {
    sendAdminOpsTelegramBestEffort({
      title: input.title,
      body: input.body,
      actionUrl: input.actionUrl,
      severity,
      metadata: input.metadata,
    });
  }

  try {
    const db = options?.serviceClient ?? createServiceRoleClient();
    const adminIds = await listActiveAdminUserIds(db);
    if (adminIds.length === 0) return 0;

    let deliveredAdmins = 0;
    let anyQueuedEmail = false;
    for (const adminId of adminIds) {
      const mergedMeta: Readonly<Record<string, unknown>> = {
        ...(input.metadata ?? {}),
        ...(input.severity ? { severity: input.severity } : {}),
      };
      const res = await tryDispatchNotification(
        {
          ...input,
          userId: adminId,
          dedupeKey: `${input.dedupeKey}:${adminId}`.slice(0, 160),
          metadata: mergedMeta,
          sendEmail: shouldSendEmail,
          ...(emailTemplateKey ? { emailTemplateKey } : {}),
          ...(shouldSendEmail
            ? {
                emailPayload: {
                  ...(input.emailPayload ?? mergedMeta),
                  severity,
                },
              }
            : {}),
          mandatoryTransactional,
          skipOutboxFlush: true,
        },
        { serviceClient: db }
      );
      if (res.inAppWritten || res.pushScheduled === true) {
        deliveredAdmins += 1;
      }
      if (res.emailQueued) anyQueuedEmail = true;
    }

    if (anyQueuedEmail && !input.skipOutboxFlush) {
      scheduleOutboxFlush(db);
    }
    return deliveredAdmins;
  } catch {
    return 0;
  }
}

/** Non-blocking wrapper fanning out an operational admin alert with severity-based channels. */
export async function tryDispatchAdminAlert(
  input: AdminAlertInput,
  options?: DispatchOptions
): Promise<number> {
  try {
    return await dispatchToActiveAdmins(input, options);
  } catch {
    return 0;
  }
}

/** Loads authenticated user's notification list and unread count using session RLS. */
export async function getAuthorizedNotificationInbox(
  options?: { readonly limit?: number | undefined; readonly unreadOnly?: boolean | undefined },
  client?: TypedSupabaseClient,
  verifiedActor?: AuthorizedActor
): Promise<NotificationInboxSummary> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = verifiedActor ?? (await authorize({ client: db }));
  const [rows, unreadCount] = await Promise.all([
    listUserNotifications(db, actor.userId, options),
    countUserUnreadNotifications(db, actor.userId),
  ]);
  return { unreadCount, notifications: rows.map(mapNotificationRow) };
}

/** Marks a single owned notification read after verifying live session ownership. */
export async function markAuthorizedNotificationRead(
  notificationId: string,
  client?: TypedSupabaseClient,
  verifiedActor?: AuthorizedActor
): Promise<NotificationItemView> {
  const db = client ?? (await createServerSupabaseClient());
  if (!verifiedActor) {
    await authorize({ client: db });
  }
  const row = await markNotificationReadRpc(db, uuidSchema.parse(notificationId));
  return mapNotificationRow(row);
}

/** Marks all unread notifications belonging to the authenticated caller as read. */
export async function markAllAuthorizedNotificationsRead(
  client?: TypedSupabaseClient,
  verifiedActor?: AuthorizedActor
): Promise<number> {
  const db = client ?? (await createServerSupabaseClient());
  if (!verifiedActor) {
    await authorize({ client: db });
  }
  return markAllNotificationsReadRpc(db);
}
