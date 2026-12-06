// src/server/domains/notifications/notification-bus.service.ts
// Central notification event bus: preference gating, in-app persistence, outbox email queueing, and inbox APIs.
import "server-only";

import {
  parseNotificationCategory,
  sanitizeInternalActionUrl,
} from "@/lib/domain/notifications.types";
import { uuidSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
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

import type {
  DispatchNotificationInput,
  NotificationCategory,
  NotificationInboxSummary,
  NotificationItemView,
} from "@/lib/domain/notifications.types";
import type { Tables } from "@/server/data/database.types";
import type { NotificationSummaryRow } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface DispatchNotificationResult {
  readonly inAppWritten: boolean;
  readonly emailQueued: boolean;
  readonly skippedReason?: string;
}

export interface DispatchOptions {
  readonly serviceClient?: TypedSupabaseClient | undefined;
}

function mapNotificationRow(row: NotificationSummaryRow): NotificationItemView {
  return {
    id: row.id,
    category: parseNotificationCategory(row.category),
    title: row.title,
    body: row.body,
    actionUrl: sanitizeInternalActionUrl(row.action_url),
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

function normalizeOutboxKey(dedupeKey: string, explicitKey?: string): string {
  const custom = explicitKey?.trim();
  const base = custom && custom.length > 0 ? custom : `email:${dedupeKey.trim()}`;
  return base.length >= 8 ? base.slice(0, 160) : base.padEnd(8, "0");
}

function resolveCategoryAllowed(
  category: NotificationCategory,
  prefs: Tables<"notification_preferences"> | null
): { readonly allowed: boolean; readonly reason?: string } {
  if (!prefs) {
    return category === "marketing"
      ? { allowed: false, reason: "marketing_opt_out" }
      : { allowed: true };
  }
  if (category === "marketing" && !prefs.marketing_opt_in) {
    return { allowed: false, reason: "marketing_opt_out" };
  }
  if (category === "order" && !prefs.order_updates) {
    return { allowed: false, reason: "order_updates_disabled" };
  }
  if (category === "subscription" && !prefs.subscription_updates) {
    return { allowed: false, reason: "subscription_updates_disabled" };
  }
  return { allowed: true };
}

/**
 * Persists a deduplicated in-app alert, respects notification preferences, queues a durable email job
 * when opted in, and schedules non-blocking `after()` flushing.
 */
export async function dispatchNotification(
  input: DispatchNotificationInput,
  options?: DispatchOptions
): Promise<DispatchNotificationResult> {
  const db = options?.serviceClient ?? createServiceRoleClient();
  const prefs = await getNotificationPreferencesByUserId(db, input.userId);
  const gate = resolveCategoryAllowed(input.category, prefs);

  if (!gate.allowed) {
    return {
      inAppWritten: false,
      emailQueued: false,
      ...(gate.reason ? { skippedReason: gate.reason } : {}),
    };
  }

  const safeActionUrl = sanitizeInternalActionUrl(input.actionUrl);
  const normalizedDedupe = input.dedupeKey.trim().slice(0, 160) || null;
  const allowInApp = prefs ? prefs.in_app_enabled : true;
  const allowEmail = prefs ? prefs.email_enabled : true;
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

  if (allowPush) {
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
          tag: normalizedDedupe ?? undefined,
          bypassPreferenceGate: true,
        },
        { serviceClient: db }
      );
    });
  }

  let emailQueued = false;
  if (allowEmail && input.sendEmail && input.emailTemplateKey) {
    await enqueueEmailOutboxJob(db, {
      recipientUserId: input.userId,
      templateKey: input.emailTemplateKey,
      idempotencyKey: normalizeOutboxKey(input.dedupeKey, input.emailIdempotencyKey),
      payload: {
        ...(input.emailPayload ?? input.metadata ?? {}),
        title: input.title.trim().slice(0, 160),
        body: input.body.trim().slice(0, 600),
        ...(safeActionUrl ? { action_url: safeActionUrl } : {}),
      },
    });
    emailQueued = true;
    if (!input.skipOutboxFlush) {
      scheduleOutboxFlush(db);
    }
  }

  return { inAppWritten, emailQueued };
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

/** Fans out an operational alert cleanly to every active non-revoked admin profile. */
export async function dispatchToActiveAdmins(
  input: Omit<DispatchNotificationInput, "userId">,
  options?: DispatchOptions
): Promise<number> {
  try {
    const db = options?.serviceClient ?? createServiceRoleClient();
    const adminIds = await listActiveAdminUserIds(db);
    if (adminIds.length === 0) return 0;

    let anyQueuedEmail = false;
    for (const adminId of adminIds) {
      const res = await tryDispatchNotification(
        {
          ...input,
          userId: adminId,
          dedupeKey: `${input.dedupeKey}:${adminId}`.slice(0, 160),
          skipOutboxFlush: true,
        },
        { serviceClient: db }
      );
      if (res.emailQueued) anyQueuedEmail = true;
    }

    if (anyQueuedEmail && !input.skipOutboxFlush) {
      scheduleOutboxFlush(db);
    }
    return adminIds.length;
  } catch {
    return 0;
  }
}

/** Loads authenticated user's notification list and unread count using session RLS. */
export async function getAuthorizedNotificationInbox(
  options?: { readonly limit?: number | undefined; readonly unreadOnly?: boolean | undefined },
  client?: TypedSupabaseClient
): Promise<NotificationInboxSummary> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const [rows, unreadCount] = await Promise.all([
    listUserNotifications(db, actor.userId, options),
    countUserUnreadNotifications(db, actor.userId),
  ]);
  return { unreadCount, notifications: rows.map(mapNotificationRow) };
}

/** Marks a single owned notification read after verifying live session ownership. */
export async function markAuthorizedNotificationRead(
  notificationId: string,
  client?: TypedSupabaseClient
): Promise<NotificationItemView> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ client: db });
  const row = await markNotificationReadRpc(db, uuidSchema.parse(notificationId));
  return mapNotificationRow(row);
}

/** Marks all unread notifications belonging to the authenticated caller as read. */
export async function markAllAuthorizedNotificationsRead(
  client?: TypedSupabaseClient
): Promise<number> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ client: db });
  return markAllNotificationsReadRpc(db);
}
