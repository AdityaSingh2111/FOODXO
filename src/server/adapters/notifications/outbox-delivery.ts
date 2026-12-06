// src/server/adapters/notifications/outbox-delivery.ts
// Single-row outbox delivery routing for email, private in_app, and admin_ops Telegram with per-batch user email cache.
import "server-only";

import { getServerEnv } from "@/config/env.server";
import {
  parseNotificationCategory,
  sanitizeInternalActionUrl,
} from "@/lib/domain/notifications.types";
import { uuidSchema } from "@/lib/validation";
import { upsertInAppNotification } from "@/server/data/repositories";

import { sendTransactionalEmail } from "./email-provider";
import { sendTelegramMessage } from "./telegram.adapter";
import { buildEmailContent, buildTelegramMessage } from "./templates";

import type { NotificationDeliveryResult } from "./resend.adapter";
import type { Json, Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type UserEmailLookupCache = Map<string, Promise<string | null>>;

function asRecord(payload: NonNullable<Json>): Record<string, unknown> {
  return typeof payload === "object" && !Array.isArray(payload)
    ? (payload as Record<string, unknown>)
    : {};
}

function readString(data: Record<string, unknown>, key: string): string | null {
  const value = data[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

async function lookupCachedUserEmail(
  db: TypedSupabaseClient,
  userId: string,
  cache: UserEmailLookupCache
): Promise<string | null> {
  const existing = cache.get(userId);
  if (existing) {
    return existing;
  }

  const lookupPromise = db.auth.admin
    .getUserById(userId)
    .then(({ data: userResult, error }) =>
      error || !userResult.user?.email ? null : userResult.user.email
    )
    .catch(() => null);

  cache.set(userId, lookupPromise);
  return lookupPromise;
}

async function resolveEmailAddress(
  db: TypedSupabaseClient,
  row: Tables<"notification_outbox">,
  emailCache: UserEmailLookupCache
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

  const resolvedEmail = await lookupCachedUserEmail(db, row.recipient, emailCache);
  if (!resolvedEmail) {
    return { email: null, error: "Customer profile has no deliverable email address." };
  }

  return { email: resolvedEmail };
}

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

/** Delivers one claimed `notification_outbox` row over `in_app`, `email`, or `admin_ops` Telegram. */
export async function deliverSingleNotification(
  db: TypedSupabaseClient,
  row: Tables<"notification_outbox">,
  emailCache: UserEmailLookupCache
): Promise<NotificationDeliveryResult> {
  if (row.channel === "in_app") {
    return materializeInAppOutboxRow(db, row);
  }

  if (row.channel === "email") {
    const resolved = await resolveEmailAddress(db, row, emailCache);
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
