// src/server/adapters/notifications/dispatcher.ts
// Claims due notification_outbox rows with SKIP LOCKED and routes delivery via Resend/Telegram.
import "server-only";

import { getServerEnv } from "@/config/env.server";
import { formatInrFromPaise } from "@/lib/utils/money";
import { uuidSchema } from "@/lib/validation";
import {
  claimOutboxNotifications,
  markOutboxNotificationFailed,
  markOutboxNotificationRetry,
  markOutboxNotificationSent,
} from "@/server/data/repositories";
import { createServiceRoleClient } from "@/server/data/supabase/service";

import { sendResendEmail } from "./resend.adapter";
import { sendTelegramMessage } from "./telegram.adapter";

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

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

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

function readNumber(data: Record<string, unknown>, key: string): number | null {
  const value = data[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function buildEmailContent(
  templateKey: string,
  payload: NonNullable<Json>
): { readonly subject: string; readonly html: string; readonly text: string } {
  const data = asRecord(payload);
  const orderRef = readString(data, "order_number") ?? readString(data, "order_id") ?? "your order";
  const amountPaise = readNumber(data, "amount_paise");
  const formattedAmount = amountPaise !== null ? formatInrFromPaise(amountPaise) : null;

  let subject = `Order Notification (${orderRef})`;
  let headline = `Update for order ${orderRef}`;
  let detail = `Status update recorded for order ${orderRef}.`;

  switch (templateKey) {
    case "order_expired": {
      subject = `Order ${orderRef} Expired`;
      headline = `Payment window expired for ${orderRef}`;
      detail = `Your order ${orderRef} was automatically expired because the UPI payment window elapsed before confirmation. Reserved portions have been released.`;
      break;
    }
    case "customer_order_payment_verified": {
      subject = `Payment Verified — Order ${orderRef}`;
      headline = `Your payment for ${orderRef} is verified`;
      detail = `Your manual UPI payment for order ${orderRef} has been confirmed and the kitchen has been notified.`;
      break;
    }
    case "customer_manual_upi_rejected": {
      const note = readString(data, "note");
      subject = `Action Needed: Payment Verification Issue (${orderRef})`;
      headline = `Payment could not be verified for ${orderRef}`;
      detail = note
        ? `Your UPI submission for order ${orderRef} was rejected: ${note}`
        : `Your UPI submission for order ${orderRef} could not be verified. Please submit a valid 12-digit UTR or contact support.`;
      break;
    }
    case "order_status_updated": {
      const toStatus = readString(data, "to_status") ?? "updated";
      subject = `Order ${orderRef} is now ${toStatus.replaceAll("_", " ")}`;
      headline = `Order ${orderRef} status updated`;
      detail = `Order ${orderRef} transitioned to "${toStatus.replaceAll("_", " ")}".`;
      break;
    }
    case "customer_refund_approved": {
      subject = `Refund Approved — Order ${orderRef}`;
      headline = `Refund request approved`;
      detail = formattedAmount
        ? `Your refund of ${formattedAmount} for order ${orderRef} has been approved.`
        : `Your refund for order ${orderRef} has been approved.`;
      break;
    }
    case "customer_refund_processed": {
      const ref = readString(data, "external_refund_reference");
      subject = `Refund Processed — Order ${orderRef}`;
      headline = `Refund completed`;
      detail = formattedAmount
        ? `Your refund of ${formattedAmount} for order ${orderRef} has been processed${ref ? ` (Ref: ${ref})` : ""}.`
        : `Your refund for order ${orderRef} has been processed${ref ? ` (Ref: ${ref})` : ""}.`;
      break;
    }
    case "customer_refund_rejected": {
      const reason = readString(data, "reason");
      subject = `Refund Request Update — Order ${orderRef}`;
      headline = `Refund request was declined`;
      detail = reason
        ? `Your refund request for order ${orderRef} was rejected: ${reason}`
        : `Your refund request for order ${orderRef} was declined.`;
      break;
    }
    default:
      break;
  }

  const html = [
    `<div style="font-family:sans-serif;line-height:1.5;color:#111827">`,
    `<h2 style="margin:0 0 12px">${escapeHtml(headline)}</h2>`,
    `<p style="margin:0 0 12px">${escapeHtml(detail)}</p>`,
    `</div>`,
  ].join("");

  return { subject, html, text: `${headline}\n\n${detail}` };
}

function buildTelegramMessage(templateKey: string, payload: NonNullable<Json>): string {
  const data = asRecord(payload);
  const orderRef = readString(data, "order_number") ?? readString(data, "order_id") ?? "unknown";
  const amountPaise = readNumber(data, "amount_paise");
  const amountLine = amountPaise !== null ? `\nAmount: ${formatInrFromPaise(amountPaise)}` : "";

  switch (templateKey) {
    case "admin_manual_upi_verification_needed":
      return `Manual UPI Verification Needed\nOrder: ${orderRef}${amountLine}`;
    case "chef_new_order_placed":
      return `New Confirmed Order Ready for Kitchen Review\nOrder: ${orderRef}`;
    case "admin_manual_refund_requested":
      return `Manual Refund Requested\nOrder: ${orderRef}${amountLine}`;
    default:
      return `Alert (${templateKey})\nOrder: ${orderRef}${amountLine}`;
  }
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
    return sendResendEmail({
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
