// src/server/adapters/notifications/templates.ts
// Brand-driven email and Telegram operational alert formatters for notification_outbox.
import "server-only";

import { brandConfig, getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { formatInrFromPaise } from "@/lib/utils/money";

import { renderBrandedEmailHtml } from "./email-layout";

import type { Json } from "@/server/data/database.types";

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

/** Resolves customer-visible support email (`NEXT_PUBLIC_SUPPORT_EMAIL` or default contact). */
function resolveActiveSupportEmail(): string {
  return brandConfig.communications.supportEmail ?? brandConfig.contact.supportEmail;
}

function buildSupportGuidance(supportEmail: string): string {
  return `${brandConfig.communications.supportLabel} (${supportEmail})`;
}

/**
 * Formats branded transactional email subject, HTML body, and plaintext fallback from `brandConfig`.
 */
export function buildEmailContent(
  templateKey: string,
  payload: NonNullable<Json>
): { readonly subject: string; readonly html: string; readonly text: string } {
  const data = asRecord(payload);
  const orderId = readString(data, "order_id");
  const orderRef = readString(data, "order_number") ?? orderId ?? "your order";
  const amountPaise = readNumber(data, "amount_paise");
  const formattedAmount = amountPaise !== null ? formatInrFromPaise(amountPaise) : null;
  const siteUrl = getCanonicalSiteUrl();
  const supportEmail = resolveActiveSupportEmail();

  let rawSubject = `Order Notification (${orderRef})`;
  let headline = `Update for order ${orderRef}`;
  let detail = `Status update recorded for order ${orderRef}.`;
  let ctaLabel = "View your orders";
  let ctaHref = orderId
    ? `${siteUrl}${routes.customer.orderDetail(orderId)}`
    : `${siteUrl}${routes.customer.orders}`;

  switch (templateKey) {
    case "order_placed": {
      rawSubject = `Order Placed — ${orderRef}`;
      headline = `Your order ${orderRef} is placed`;
      detail = formattedAmount
        ? `We have received your order ${orderRef} (${formattedAmount}) and routed it to your neighborhood kitchen.`
        : `We have received your order ${orderRef} and routed it to your neighborhood kitchen.`;
      ctaLabel = "Track your order";
      break;
    }
    case "order_expired": {
      rawSubject = `Order ${orderRef} Expired`;
      headline = `Payment window expired for ${orderRef}`;
      detail = `Your order ${orderRef} was automatically expired because the UPI payment window elapsed before confirmation. Reserved portions have been released.`;
      ctaLabel = "Browse kitchens";
      ctaHref = `${siteUrl}${routes.public.kitchens}`;
      break;
    }
    case "customer_order_payment_verified": {
      rawSubject = `Payment Verified — Order ${orderRef}`;
      headline = `Your payment for ${orderRef} is verified`;
      detail = `Your manual UPI payment for order ${orderRef} has been confirmed and the kitchen has been notified.`;
      ctaLabel = "Track kitchen prep";
      break;
    }
    case "customer_manual_upi_rejected": {
      const note = readString(data, "note");
      rawSubject = `Action Needed: Payment Verification Issue (${orderRef})`;
      headline = `Payment could not be verified for ${orderRef}`;
      detail = note
        ? `Your UPI submission for order ${orderRef} was rejected: ${note}`
        : `Your UPI submission for order ${orderRef} could not be verified. Please submit a valid 12-digit UTR or contact ${buildSupportGuidance(supportEmail)}.`;
      ctaLabel = "Re-check payment details";
      break;
    }
    case "order_status_updated": {
      const toStatus = readString(data, "to_status") ?? "updated";
      rawSubject = `Order ${orderRef} is now ${toStatus.replaceAll("_", " ")}`;
      headline = `Order ${orderRef} status updated`;
      detail = `Order ${orderRef} transitioned to "${toStatus.replaceAll("_", " ")}".`;
      ctaLabel = "View order status";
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
    case "partner_application_decided": {
      const decision = readString(data, "decision") ?? "updated";
      const note = readString(data, "admin_note");
      rawSubject = `Chef Partner Application ${decision}`;
      headline = `Partner application ${decision}`;
      detail = note
        ? `Your home chef application status is now "${decision}": ${note}`
        : `Your home chef application status has been updated to "${decision}".`;
      ctaLabel = decision === "approved" ? "Open Chef Portal" : "View Application";
      ctaHref =
        decision === "approved"
          ? `${siteUrl}${routes.chef.dashboard}`
          : `${siteUrl}${routes.public.partnerApply}`;
      break;
    }
    default:
      break;
  }

  const subject = `[${brandConfig.name}] ${rawSubject}`;
  const html = renderBrandedEmailHtml({ headline, detail, ctaLabel, ctaHref, supportEmail });
  const text = [
    headline,
    "",
    detail,
    "",
    `${ctaLabel}: ${ctaHref}`,
    "--",
    `${brandConfig.name} — ${brandConfig.tagline}`,
    brandConfig.supportingMessage,
    buildSupportGuidance(supportEmail),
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
