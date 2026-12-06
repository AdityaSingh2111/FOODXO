// src/server/adapters/notifications/templates.ts
// Brand-driven email and Telegram operational alert formatters for notification_outbox.
import "server-only";

import { brandConfig } from "@/config/brand";
import { formatInrFromPaise } from "@/lib/utils/money";

import { renderBrandedEmailHtml } from "./email-layout";
import { resolveEmailTemplateFields } from "./email-template-cases";

import type { Json } from "@/server/data/database.types";

function asRecord(payload: NonNullable<Json>): Record<string, unknown> {
  return typeof payload === "object" && !Array.isArray(payload)
    ? (payload as Record<string, unknown>)
    : {};
}

function readString(data: Record<string, unknown>, key: string): string | null {
  const value = data[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function readNumber(data: Record<string, unknown>, key: string): number | null {
  const value = data[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function resolveActiveSupportEmail(): string {
  return brandConfig.communications.supportEmail ?? brandConfig.contact.supportEmail;
}

function buildSupportGuidance(supportEmail: string): string {
  return `${brandConfig.communications.supportLabel} (${supportEmail})`;
}

/** Formats branded email subject, HTML body, and plaintext fallback from `brandConfig`. */
export function buildEmailContent(
  templateKey: string,
  payload: NonNullable<Json>
): { readonly subject: string; readonly html: string; readonly text: string } {
  const data = asRecord(payload);
  const supportEmail = resolveActiveSupportEmail();
  const supportGuidance = buildSupportGuidance(supportEmail);
  const resolved = resolveEmailTemplateFields(templateKey, data, supportGuidance);

  const subject = `[${brandConfig.name}] ${resolved.rawSubject}`;
  const html = renderBrandedEmailHtml({
    headline: resolved.headline,
    detail: resolved.detail,
    ctaLabel: resolved.ctaLabel,
    ctaHref: resolved.ctaHref,
    supportEmail,
  });
  const text = [
    resolved.headline,
    "",
    resolved.detail,
    "",
    `${resolved.ctaLabel}: ${resolved.ctaHref}`,
    "--",
    `${brandConfig.name} — ${brandConfig.tagline}`,
    brandConfig.supportingMessage,
    supportGuidance,
  ].join("\n");

  return { subject, html, text };
}

/** Formats operational Telegram alert headers and messages for `admin_ops`. */
export function buildTelegramMessage(templateKey: string, payload: NonNullable<Json>): string {
  const data = asRecord(payload);
  const orderRef = readString(data, "order_number") ?? readString(data, "order_id") ?? "unknown";
  const amountPaise = readNumber(data, "amount_paise");
  const amountLine = amountPaise !== null ? `\nAmount: ${formatInrFromPaise(amountPaise)}` : "";
  const header = `[${brandConfig.name}]`;

  switch (templateKey) {
    case "admin_manual_upi_verification_needed":
      return `${header} Manual UPI Verification Needed\nOrder: ${orderRef}${amountLine}`;
    case "admin_manual_refund_requested":
      return `${header} Manual Refund Requested\nOrder: ${orderRef}${amountLine}`;
    case "admin_ops_alert": {
      const severity = readString(data, "severity")?.toUpperCase() ?? "OPS";
      const title = readString(data, "title") ?? "Admin Operations Alert";
      const body = readString(data, "body") ?? "";
      const actionUrl = readString(data, "action_url");
      return [`${header} [${severity}] ${title}`, body, actionUrl ? `Path: ${actionUrl}` : ""]
        .filter((line) => line.length > 0)
        .join("\n");
    }
    default:
      return `${header} Admin Alert (${templateKey})\nRef: ${orderRef}${amountLine}`;
  }
}
