// src/server/adapters/notifications/email-template-account-cases.ts
// Dedicated template switch cases for subscription, partner onboarding, support, and chef payout emails.
import "server-only";

import { getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { EmailTemplateResolvedFields } from "./email-template-cases";

function readStr(data: Record<string, unknown>, key: string): string | null {
  const value = data[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function readNum(data: Record<string, unknown>, key: string): number | null {
  const value = data[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Resolves subscription, partner application, support ticket, and chef payout email templates. */
export function resolveAccountEmailTemplateFields(
  templateKey: string,
  data: Record<string, unknown>,
  defaultFields: EmailTemplateResolvedFields,
  amt: string | null
): EmailTemplateResolvedFields | null {
  const subId = readStr(data, "subscription_id");
  const subNumber = readStr(data, "subscription_number");
  const subRef = subNumber ?? subId ?? "your tiffin plan";
  const siteUrl = getCanonicalSiteUrl();

  switch (templateKey) {
    case "subscription_payment_decided": {
      const approved = data.approved === true;
      return {
        ...defaultFields,
        rawSubject: approved
          ? `Tiffin Activated — ${subRef}`
          : `Action Needed: Tiffin Payment Rejected (${subRef})`,
        headline: approved
          ? `Your tiffin plan ${subRef} is active`
          : "Tiffin payment could not be verified",
        detail: readStr(data, "body") ?? `Subscription ${subRef} payment review completed.`,
        ctaLabel: "View tiffin schedule",
      };
    }
    case "subscription_cancelled":
      return {
        ...defaultFields,
        rawSubject: `Tiffin Cancelled — ${subRef}`,
        headline: `Your tiffin plan ${subRef} was cancelled`,
        detail:
          readStr(data, "body") ??
          `Subscription ${subRef} was cancelled and remaining meals were released.`,
        ctaLabel: "View tiffin plans",
      };
    case "subscription_vacation_extended": {
      const kitchenName = readStr(data, "kitchen_name") ?? "Your kitchen";
      const extendedUntil = readStr(data, "extended_until");
      return {
        ...defaultFields,
        rawSubject: `Tiffin Schedule Extended — ${subRef}`,
        headline: `Schedule extended for ${subRef}`,
        detail:
          readStr(data, "body") ??
          `${kitchenName} scheduled leave. Your tiffin ${subRef} has been extended${extendedUntil ? ` through ${extendedUntil}` : ""} with zero credits lost.`,
        ctaLabel: "View tiffin schedule",
      };
    }
    case "partner_application_decided": {
      const decision = readStr(data, "decision") ?? "updated";
      const note = readStr(data, "admin_note");
      return {
        ...defaultFields,
        rawSubject: `Chef Partner Application ${decision}`,
        headline: `Partner application ${decision}`,
        detail: note
          ? `Your home chef application is now "${decision}": ${note}`
          : `Your home chef application status is now "${decision}".`,
        ctaLabel: decision === "approved" ? "Open Chef Portal" : "View Application",
        ctaHref:
          decision === "approved"
            ? `${siteUrl}${routes.chef.dashboard}`
            : `${siteUrl}${routes.public.partnerApply}`,
      };
    }
    case "support_ticket_reply": {
      const ticketNumber = readStr(data, "ticket_number") ?? "Support Ticket";
      return {
        ...defaultFields,
        rawSubject: `Support Reply — ${ticketNumber}`,
        headline: `Support update on ${ticketNumber}`,
        detail: readStr(data, "body") ?? "Our support team posted a new reply to your ticket.",
        ctaLabel: "View Support Ticket",
        ctaHref: `${siteUrl}${routes.public.support}`,
      };
    }
    case "chef_payout_settled": {
      const netPaise = readNum(data, "net_payout_paise");
      const netLabel = netPaise !== null ? formatInrFromPaise(netPaise) : amt;
      const utr = readStr(data, "utr_reference");
      return {
        ...defaultFields,
        rawSubject: netLabel ? `Payout Settled — ${netLabel}` : "Payout Settled",
        headline: "Kitchen payout settled",
        detail:
          readStr(data, "body") ??
          `Your kitchen payout${netLabel ? ` of ${netLabel}` : ""} has been settled${utr ? ` (Ref: ${utr})` : ""}.`,
        ctaLabel: "View Payouts",
        ctaHref: `${siteUrl}${routes.chef.payouts}`,
      };
    }
    case "admin_ops_alert": {
      const severity = readStr(data, "severity") ?? "action_required";
      const prefix =
        severity === "critical"
          ? "[CRITICAL]"
          : severity === "info"
            ? "[Ops Info]"
            : "[Action Required]";
      const title = readStr(data, "title") ?? "Admin Operations Alert";
      return {
        ...defaultFields,
        rawSubject: `${prefix} ${title}`,
        headline: title,
        detail: readStr(data, "body") ?? "Review this operational alert in the Admin Portal.",
        ctaLabel: "Open Admin Portal",
        ctaHref: readStr(data, "action_url")
          ? defaultFields.ctaHref
          : `${siteUrl}${routes.admin.dashboard}`,
      };
    }
    default:
      return null;
  }
}
