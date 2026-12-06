// src/server/adapters/notifications/email-template-cases.ts
// Dedicated template switch cases for order and refund notification_outbox emails.
import "server-only";

import { brandConfig, getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { sanitizeInternalActionUrl } from "@/lib/domain/notifications.types";
import { formatInrFromPaise } from "@/lib/utils/money";

import { resolveAccountEmailTemplateFields } from "./email-template-account-cases";

export interface EmailTemplateResolvedFields {
  readonly rawSubject: string;
  readonly headline: string;
  readonly detail: string;
  readonly ctaLabel: string;
  readonly ctaHref: string;
}

function readStr(data: Record<string, unknown>, key: string): string | null {
  const value = data[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function readNum(data: Record<string, unknown>, key: string): number | null {
  const value = data[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Resolves template-specific email subject, headline, body copy, and safe CTA URL. */
export function resolveEmailTemplateFields(
  templateKey: string,
  data: Record<string, unknown>,
  supportGuidance: string
): EmailTemplateResolvedFields {
  const orderId = readStr(data, "order_id");
  const subId = readStr(data, "subscription_id");
  const orderNumber = readStr(data, "order_number");
  const subNumber = readStr(data, "subscription_number");
  const orderRef = orderNumber ?? orderId ?? "your order";
  const subRef = subNumber ?? subId ?? "your tiffin plan";
  const amountPaise = readNum(data, "amount_paise");
  const amt = amountPaise !== null ? formatInrFromPaise(amountPaise) : null;
  const siteUrl = getCanonicalSiteUrl();
  const safePath = sanitizeInternalActionUrl(readStr(data, "action_url"));

  const fallbackHref = safePath
    ? `${siteUrl}${safePath}`
    : orderId
      ? `${siteUrl}${routes.customer.orderDetail(orderId)}`
      : subId
        ? `${siteUrl}${routes.customer.subscriptionDetail(subId)}`
        : `${siteUrl}${routes.customer.orders}`;
  const defaultFields: EmailTemplateResolvedFields = {
    rawSubject: readStr(data, "title") ?? `Update (${orderNumber ?? subNumber ?? "Notification"})`,
    headline: readStr(data, "title") ?? `Update from ${brandConfig.name}`,
    detail: readStr(data, "body") ?? "Status update recorded.",
    ctaLabel: "Open notification",
    ctaHref: fallbackHref,
  };

  const accountMatch = resolveAccountEmailTemplateFields(templateKey, data, defaultFields, amt);
  if (accountMatch) {
    return accountMatch;
  }

  switch (templateKey) {
    case "order_placed":
      return {
        ...defaultFields,
        rawSubject: `Order Placed — ${orderRef}`,
        headline: `Your order ${orderRef} is placed`,
        detail: amt
          ? `We received your order ${orderRef} (${amt}). Complete payment to send it to your kitchen.`
          : `We received your order ${orderRef}. Complete payment to send it to your kitchen.`,
        ctaLabel: "Track your order",
      };
    case "order_wallet_confirmed":
      return {
        ...defaultFields,
        rawSubject: `Order Confirmed — ${orderRef}`,
        headline: `Your order ${orderRef} is confirmed`,
        detail:
          readStr(data, "body") ??
          (amt
            ? `Your order ${orderRef} (${amt}) is paid via ${brandConfig.name} Credits and sent to the kitchen.`
            : `Your order ${orderRef} is paid via ${brandConfig.name} Credits and sent to the kitchen.`),
        ctaLabel: "Track your order",
      };
    case "order_sla_cancelled":
      return {
        ...defaultFields,
        rawSubject: `Order Auto-Cancelled — ${orderRef}`,
        headline: `Order ${orderRef} was auto-cancelled`,
        detail:
          readStr(data, "body") ??
          `Your order ${orderRef} could not be accepted by the kitchen in time and was auto-cancelled with a refund initiated.`,
        ctaLabel: "View Order & Refund",
      };
    case "order_expired":
      return {
        ...defaultFields,
        rawSubject: `Order ${orderRef} Expired`,
        headline: `Payment window expired for ${orderRef}`,
        detail: `Order ${orderRef} expired because the UPI payment window elapsed before confirmation. Reserved portions have been released.`,
        ctaLabel: "Browse kitchens",
        ctaHref: `${siteUrl}${routes.public.kitchens}`,
      };
    case "customer_order_payment_verified":
      return {
        ...defaultFields,
        rawSubject: `Payment Verified — Order ${orderRef}`,
        headline: `Your payment for ${orderRef} is verified`,
        detail: `Your payment for order ${orderRef} is confirmed and the home kitchen has received your ticket.`,
        ctaLabel: "Track kitchen prep",
      };
    case "customer_manual_upi_rejected": {
      const note = readStr(data, "note");
      return {
        ...defaultFields,
        rawSubject: `Action Needed: Payment Verification Issue (${orderRef})`,
        headline: `Payment could not be verified for ${orderRef}`,
        detail: note
          ? `Your UPI submission for order ${orderRef} was rejected: ${note}`
          : `Your UPI submission for order ${orderRef} could not be verified. Contact ${supportGuidance} for help.`,
        ctaLabel: "Review payment details",
      };
    }
    case "order_status_updated": {
      const toStatus = readStr(data, "to_status") ?? "updated";
      return {
        ...defaultFields,
        rawSubject: `Order ${orderRef} is now ${toStatus.replaceAll("_", " ")}`,
        headline: `Order ${orderRef} status updated`,
        detail: `Order ${orderRef} transitioned to "${toStatus.replaceAll("_", " ")}".`,
        ctaLabel: "View order status",
      };
    }
    case "chef_new_order_placed":
      return {
        ...defaultFields,
        rawSubject: `New Order ${orderRef} Ready for Prep`,
        headline: `New order ${orderRef} confirmed`,
        detail: `Customer payment for order ${orderRef} is verified. Open your Chef Orders queue to accept and start prep.`,
        ctaLabel: "Open Chef Orders",
        ctaHref: `${siteUrl}${routes.chef.orders}`,
      };
    case "customer_refund_approved": {
      const hasOrd = Boolean(orderNumber || orderId);
      const hasSub = Boolean(subNumber || subId);
      const target = hasOrd ? `order ${orderRef}` : hasSub ? `tiffin ${subRef}` : "your payment";
      const subjRef = orderNumber ?? orderId ?? subNumber ?? subId;
      return {
        ...defaultFields,
        rawSubject: subjRef ? `Refund Approved — ${subjRef}` : "Refund Approved",
        headline: "Refund request approved",
        detail: amt
          ? `Your refund of ${amt} for ${target} has been approved.`
          : `Your refund for ${target} has been approved.`,
      };
    }
    case "customer_refund_processed": {
      const ref = readStr(data, "external_refund_reference");
      const hasOrd = Boolean(orderNumber || orderId);
      const hasSub = Boolean(subNumber || subId);
      const subjRef = hasOrd ? `Order ${orderRef}` : hasSub ? `Tiffin ${subRef}` : null;
      const targetPhrase = hasOrd
        ? ` for order ${orderRef}`
        : hasSub
          ? ` for tiffin ${subRef}`
          : "";
      return {
        ...defaultFields,
        rawSubject: subjRef ? `Refund Processed — ${subjRef}` : "Refund Processed",
        headline: "Refund completed",
        detail: amt
          ? `Your refund of ${amt}${targetPhrase} is processed${ref ? ` (Ref: ${ref})` : ""}.`
          : `Your refund${targetPhrase} is processed${ref ? ` (Ref: ${ref})` : ""}.`,
      };
    }
    case "customer_refund_rejected": {
      const reason = readStr(data, "reason");
      return {
        ...defaultFields,
        rawSubject: `Refund Request Update — Order ${orderRef}`,
        headline: "Refund request declined",
        detail: reason
          ? `Your refund request for order ${orderRef} was declined: ${reason}`
          : `Your refund request for order ${orderRef} was declined.`,
      };
    }
    case "refund_updated": {
      const ref = readStr(data, "reference_number") ?? orderNumber ?? subNumber;
      return {
        ...defaultFields,
        rawSubject: ref ? `Instant Refund Credited — ${ref}` : "Instant Wallet Refund Credited",
        headline: ref ? `Instant refund credited for ${ref}` : "Instant wallet refund credited",
        detail:
          readStr(data, "body") ??
          (amt
            ? `${amt} has been credited to your ${brandConfig.name} Credits wallet.`
            : `Your refund has been credited to your ${brandConfig.name} Credits wallet.`),
        ctaLabel: "View Credits Wallet",
        ctaHref: `${siteUrl}${routes.customer.wallet}`,
      };
    }
    default:
      return defaultFields;
  }
}
