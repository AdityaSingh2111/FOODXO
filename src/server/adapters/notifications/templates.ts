// src/server/adapters/notifications/templates.ts
// Brand-driven Resend email and Telegram operational alert formatters for notification_outbox.
import "server-only";

import { brandConfig } from "@/config/brand";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { Json } from "@/server/data/database.types";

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

function buildSupportGuidance(): string {
  const { supportLabel, supportEmail } = brandConfig.communications;
  return supportEmail ? `${supportLabel} (${supportEmail})` : supportLabel;
}

/**
 * Formats branded transactional email subject, HTML body, and plaintext fallback from `brandConfig`.
 */
export function buildEmailContent(
  templateKey: string,
  payload: NonNullable<Json>
): { readonly subject: string; readonly html: string; readonly text: string } {
  const data = asRecord(payload);
  const orderRef = readString(data, "order_number") ?? readString(data, "order_id") ?? "your order";
  const amountPaise = readNumber(data, "amount_paise");
  const formattedAmount = amountPaise !== null ? formatInrFromPaise(amountPaise) : null;

  let rawSubject = `Order Notification (${orderRef})`;
  let headline = `Update for order ${orderRef}`;
  let detail = `Status update recorded for order ${orderRef}.`;

  switch (templateKey) {
    case "order_expired": {
      rawSubject = `Order ${orderRef} Expired`;
      headline = `Payment window expired for ${orderRef}`;
      detail = `Your order ${orderRef} was automatically expired because the UPI payment window elapsed before confirmation. Reserved portions have been released.`;
      break;
    }
    case "customer_order_payment_verified": {
      rawSubject = `Payment Verified — Order ${orderRef}`;
      headline = `Your payment for ${orderRef} is verified`;
      detail = `Your manual UPI payment for order ${orderRef} has been confirmed and the kitchen has been notified.`;
      break;
    }
    case "customer_manual_upi_rejected": {
      const note = readString(data, "note");
      rawSubject = `Action Needed: Payment Verification Issue (${orderRef})`;
      headline = `Payment could not be verified for ${orderRef}`;
      detail = note
        ? `Your UPI submission for order ${orderRef} was rejected: ${note}`
        : `Your UPI submission for order ${orderRef} could not be verified. Please submit a valid 12-digit UTR or contact ${buildSupportGuidance()}.`;
      break;
    }
    case "order_status_updated": {
      const toStatus = readString(data, "to_status") ?? "updated";
      rawSubject = `Order ${orderRef} is now ${toStatus.replaceAll("_", " ")}`;
      headline = `Order ${orderRef} status updated`;
      detail = `Order ${orderRef} transitioned to "${toStatus.replaceAll("_", " ")}".`;
      break;
    }
    case "customer_refund_approved": {
      rawSubject = `Refund Approved — Order ${orderRef}`;
      headline = "Refund request approved";
      detail = formattedAmount
        ? `Your refund of ${formattedAmount} for order ${orderRef} has been approved.`
        : `Your refund for order ${orderRef} has been approved.`;
      break;
    }
    case "customer_refund_processed": {
      const ref = readString(data, "external_refund_reference");
      rawSubject = `Refund Processed — Order ${orderRef}`;
      headline = "Refund completed";
      detail = formattedAmount
        ? `Your refund of ${formattedAmount} for order ${orderRef} has been processed${ref ? ` (Ref: ${ref})` : ""}.`
        : `Your refund for order ${orderRef} has been processed${ref ? ` (Ref: ${ref})` : ""}.`;
      break;
    }
    case "customer_refund_rejected": {
      const reason = readString(data, "reason");
      rawSubject = `Refund Request Update — Order ${orderRef}`;
      headline = "Refund request was declined";
      detail = reason
        ? `Your refund request for order ${orderRef} was rejected: ${reason}`
        : `Your refund request for order ${orderRef} was declined.`;
      break;
    }
    default:
      break;
  }

  const subject = `[${brandConfig.name}] ${rawSubject}`;
  const supportEmail = brandConfig.communications.supportEmail;
  const supportHtml = supportEmail
    ? `${escapeHtml(brandConfig.communications.supportLabel)}: <a href="mailto:${escapeHtml(supportEmail)}" style="color:${escapeHtml(brandConfig.theme.themeColor)}">${escapeHtml(supportEmail)}</a>`
    : escapeHtml(brandConfig.communications.supportLabel);

  const html = [
    `<div style="font-family:sans-serif;line-height:1.5;color:#18181B;max-width:560px">`,
    `<p style="margin:0 0 12px;font-weight:700;font-size:14px;color:${escapeHtml(brandConfig.theme.themeColor)}">${escapeHtml(brandConfig.name)}</p>`,
    `<h2 style="margin:0 0 12px;font-size:18px">${escapeHtml(headline)}</h2>`,
    `<p style="margin:0 0 16px">${escapeHtml(detail)}</p>`,
    `<hr style="border:0;border-top:1px solid #E4E4E7;margin:16px 0" />`,
    `<p style="margin:0;font-size:12px;color:#52525B"><strong>${escapeHtml(brandConfig.name)}</strong> — ${escapeHtml(brandConfig.tagline)}<br />${escapeHtml(brandConfig.supportingMessage)}<br />${supportHtml}</p>`,
    `</div>`,
  ].join("");

  const text = [
    headline,
    "",
    detail,
    "",
    "--",
    `${brandConfig.name} — ${brandConfig.tagline}`,
    brandConfig.supportingMessage,
    buildSupportGuidance(),
  ].join("\n");

  return { subject, html, text };
}

/**
 * Formats operational Telegram alert headers and messages using `brandConfig.name`.
 */
export function buildTelegramMessage(templateKey: string, payload: NonNullable<Json>): string {
  const data = asRecord(payload);
  const orderRef = readString(data, "order_number") ?? readString(data, "order_id") ?? "unknown";
  const amountPaise = readNumber(data, "amount_paise");
  const amountLine = amountPaise !== null ? `\nAmount: ${formatInrFromPaise(amountPaise)}` : "";
  const header = `[${brandConfig.name}]`;

  switch (templateKey) {
    case "admin_manual_upi_verification_needed":
      return `${header} Manual UPI Verification Needed\nOrder: ${orderRef}${amountLine}`;
    case "chef_new_order_placed":
      return `${header} New Confirmed Order Ready for Kitchen Review\nOrder: ${orderRef}`;
    case "admin_manual_refund_requested":
      return `${header} Manual Refund Requested\nOrder: ${orderRef}${amountLine}`;
    default:
      return `${header} Alert (${templateKey})\nOrder: ${orderRef}${amountLine}`;
  }
}
