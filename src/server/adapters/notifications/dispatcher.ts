// src/server/adapters/notifications/dispatcher.ts
// Claims due notification_outbox rows with SKIP LOCKED and routes email, private in_app, and admin_ops Telegram.
import "server-only";

import { getServerEnv } from "@/config/env.server";
import {
  parseNotificationCategory,
  sanitizeInternalActionUrl,
} from "@/lib/domain/notifications.types";
import { uuidSchema } from "@/lib/validation";
import {
  claimOutboxNotifications,
  markOutboxNotificationFailed,
  markOutboxNotificationRetry,
  markOutboxNotificationSent,
  upsertInAppNotification,
} from "@/server/data/repositories";
import { createServiceRoleClient } from "@/server/data/supabase/service";

import { sendTransactionalEmail } from "./email-provider";
import { sendTelegramMessage } from "./telegram.adapter";
import { buildEmailContent, buildTelegramMessage } from "./templates";

import type { NotificationDeliveryResult } from "./resend.adapter";
import type { Json, Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface DispatchOutboxSummary {
  readonly processed: number;
  readonly sent: number;
  readonly retried: number;
  readonly failed: number;
}

export interface DispatchOutboxOptions {
  readonly client?: TypedSupabaseClient | undefined;
}

const MAX_OUTBOX_ATTEMPTS = 5;

function asRecord(payload: NonNullable<Json>): Record<string, unknown> {
  return typeof payload === "object" && !Array.isArray(payload)
    ? (payload as Record<string, unknown>)
    : {};
}

function readString(data: Record<string, unknown>, key: string): string | null {
  const value = data[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

async function resolveEmailAddress(
  db: TypedSupabaseClient,
  row: Tables<"notification_outbox">
): Promise<{ readonly email: string | null; readonly error?: string }> {
  const data = asRecord(row.payload);
  const payloadEmail = readString(data, "email");
  if (payloadEmail && payloadEmail.includes("@")) {
    return { email: payloadEmail };
  }

  if (row.recipient.includes("@")) {
    return { email: row.recipient.trim() };
  }

  if (!uuidSchema.safeParse(row.recipient).success) {
    return { email: null, error: "Invalid email recipient format." };
  }

  const { data: userResult, error } = await db.auth.admin.getUserById(row.recipient);
  if (error || !userResult.user?.email) {
    return { email: null, error: "Customer profile has no deliverable email address." };
  }

  return { email: userResult.user.email };
}

/**
 * Resolves Telegram destination strictly for platform `admin_ops` alerts.
 * Cross-chef shared group chats (`TELEGRAM_CHEF_GROUP_CHAT_ID`) are disabled to prevent PII/order leaks.
 */
function resolveAdminTelegramChatId(recipient: string): string | null {
  if (recipient.trim() !== "admin_ops") return null;
  const env = getServerEnv();
  return env.TELEGRAM_ADMIN_CHAT_ID?.trim() || null;
}

function inferCategoryFromTemplate(templateKey: string): string {
  if (templateKey.includes("refund")) return "refund";
  if (templateKey.includes("subscription")) return "subscription";
  if (templateKey.includes("partner") || templateKey.includes("verification")) return "partner";
  if (templateKey.includes("upi") || templateKey.includes("payment")) return "payment";
  if (templateKey.includes("order")) return "order";
  if (templateKey.includes("admin")) return "admin";
  return "system";
}

async function materializeInAppOutboxRow(
  db: TypedSupabaseClient,
  row: Tables<"notification_outbox">
): Promise<NotificationDeliveryResult> {
  const userId = row.recipient.trim();
  if (!uuidSchema.safeParse(userId).success) {
    return {
      delivered: false,
      permanent: true,
      error: "Invalid in_app notification recipient UUID.",
    };
  }

  const data = asRecord(row.payload);
  const fallback = buildEmailContent(row.template_key, row.payload);
  const title = readString(data, "title") ?? fallback.subject.slice(0, 160);
  const body = readString(data, "body") ?? row.template_key.replaceAll("_", " ");
  const category = parseNotificationCategory(
    readString(data, "category") ?? inferCategoryFromTemplate(row.template_key)
  );
  const actionUrl = sanitizeInternalActionUrl(
    readString(data, "action_url") ?? readString(data, "actionUrl")
  );

  await upsertInAppNotification(db, {
    userId,
    category,
    title: title.slice(0, 160),
    body: body.slice(0, 600),
    actionUrl,
    dedupeKey: row.idempotency_key.slice(0, 160),
    metadata: data,
  });

  return { delivered: true, providerId: "in_app" };
}

async function deliverSingleNotification(
  db: TypedSupabaseClient,
  row: Tables<"notification_outbox">
): Promise<NotificationDeliveryResult> {
  if (row.channel === "in_app") {
    return materializeInAppOutboxRow(db, row);
  }

  if (row.channel === "email") {
    const resolved = await resolveEmailAddress(db, row);
    if (!resolved.email) {
      return {
        delivered: false,
        permanent: true,
        error: resolved.error ?? "Email recipient could not be resolved.",
      };
    }

    const content = buildEmailContent(row.template_key, row.payload);
    return sendTransactionalEmail({
      to: resolved.email,
      subject: content.subject,
      html: content.html,
      text: content.text,
    });
  }

  if (row.channel === "telegram") {
    if (row.recipient.trim() !== "admin_ops") {
      return {
        delivered: false,
        permanent: true,
        error: "Cross-chef Telegram routing is disabled; private alerts use in_app and email.",
      };
    }

    const chatId = resolveAdminTelegramChatId(row.recipient);
    if (!chatId) {
      return {
        delivered: false,
        permanent: false,
        error: "Admin Telegram chat target is not configured.",
      };
    }

    return sendTelegramMessage({
      chatId,
      text: buildTelegramMessage(row.template_key, row.payload),
    });
  }

  return {
    delivered: false,
    permanent: true,
    error: `Unsupported notification channel: ${row.channel}`,
  };
}

/** Computes exponential backoff (`2^attempts * 60` seconds) for transient delivery retries. */
export function computeOutboxRetryAt(attempts: number, nowMs = Date.now()): Date {
  const safeAttempts = Math.max(1, attempts);
  const backoffSeconds = Math.pow(2, safeAttempts) * 60;
  return new Date(nowMs + backoffSeconds * 1000);
}

/** Claims due `notification_outbox` entries via `SKIP LOCKED` and dispatches active channels. */
export async function dispatchPendingNotifications(
  batchLimit = 25,
  options?: DispatchOutboxOptions
): Promise<DispatchOutboxSummary> {
  const db = options?.client ?? createServiceRoleClient();
  const claimedRows = await claimOutboxNotifications(db, batchLimit);

  let sent = 0;
  let retried = 0;
  let failed = 0;

  for (const row of claimedRows) {
    let result: NotificationDeliveryResult;
    try {
      result = await deliverSingleNotification(db, row);
    } catch (error: unknown) {
      result = {
        delivered: false,
        permanent: false,
        error: error instanceof Error ? error.message.slice(0, 200) : "Unexpected dispatch error.",
      };
    }

    if (result.delivered) {
      await markOutboxNotificationSent(db, row.id);
      sent += 1;
      continue;
    }

    const errorMessage = result.error ?? "Notification delivery failed.";
    if (result.permanent === true || row.attempts >= MAX_OUTBOX_ATTEMPTS) {
      await markOutboxNotificationFailed(db, row.id, errorMessage);
      failed += 1;
    } else {
      const nextAttemptAtIso = computeOutboxRetryAt(row.attempts).toISOString();
      await markOutboxNotificationRetry(db, row.id, nextAttemptAtIso, errorMessage);
      retried += 1;
    }
  }

  return {
    processed: claimedRows.length,
    sent,
    retried,
    failed,
  };
}
