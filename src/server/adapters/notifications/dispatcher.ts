// src/server/adapters/notifications/dispatcher.ts
// Claims due notification_outbox rows with SKIP LOCKED and routes delivery via Resend/Telegram.
import "server-only";

import { getServerEnv } from "@/config/env.server";
import { uuidSchema } from "@/lib/validation";
import {
  claimOutboxNotifications,
  markOutboxNotificationFailed,
  markOutboxNotificationRetry,
  markOutboxNotificationSent,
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
  if (typeof payload === "object" && !Array.isArray(payload)) {
    return payload as Record<string, unknown>;
  }
  return {};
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

function resolveTelegramChatId(recipient: string): string | null {
  const env = getServerEnv();
  const trimmed = recipient.trim();

  if (trimmed === "admin_ops") {
    return env.TELEGRAM_ADMIN_CHAT_ID?.trim() || null;
  }

  if (trimmed === "chef_ops" || uuidSchema.safeParse(trimmed).success) {
    return env.TELEGRAM_CHEF_GROUP_CHAT_ID?.trim() || env.TELEGRAM_ADMIN_CHAT_ID?.trim() || null;
  }

  if (/^-?\d+$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

async function deliverSingleNotification(
  db: TypedSupabaseClient,
  row: Tables<"notification_outbox">
): Promise<NotificationDeliveryResult> {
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
    const chatId = resolveTelegramChatId(row.recipient);
    if (!chatId) {
      return {
        delivered: false,
        permanent: false,
        error: "Telegram chat target is not configured.",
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

/**
 * Computes exponential backoff delay (`2^attempts * 60` seconds) for transient delivery retries.
 */
export function computeOutboxRetryAt(attempts: number, nowMs = Date.now()): Date {
  const safeAttempts = Math.max(1, attempts);
  const backoffSeconds = Math.pow(2, safeAttempts) * 60;
  return new Date(nowMs + backoffSeconds * 1000);
}

/**
 * Claims due `notification_outbox` entries via `rpc_claim_outbox_notifications`,
 * routes each entry through Resend or Telegram, and records `sent`, `retry`, or `failed`.
 */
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
