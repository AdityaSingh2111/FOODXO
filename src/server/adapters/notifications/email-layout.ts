// src/server/adapters/notifications/email-layout.ts
// Brand-driven mobile-first HTML email shell for notification_outbox transactional messages.
import "server-only";

import { brandConfig, getCanonicalSiteUrl } from "@/config/brand";

/** Escapes HTML metacharacters cleanly to prevent markup or script injection in emails. */
export function escapeEmailHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export interface BrandedEmailLayoutInput {
  readonly headline: string;
  readonly detail: string;
  readonly ctaLabel?: string | undefined;
  readonly ctaHref?: string | undefined;
  readonly supportEmail?: string | undefined;
}

/**
 * Renders a mobile-first table-based HTML email body driven centrally by `brandConfig`,
 * with escaped content, a CTA button anchored to `getCanonicalSiteUrl()`, and support footer.
 */
export function renderBrandedEmailHtml(input: BrandedEmailLayoutInput): string {
  const accent = escapeEmailHtml(brandConfig.theme.themeColor);
  const bg = escapeEmailHtml(brandConfig.theme.backgroundColor);
  const brandName = escapeEmailHtml(brandConfig.name);
  const tagline = escapeEmailHtml(brandConfig.tagline);
  const supporting = escapeEmailHtml(brandConfig.supportingMessage);
  const supportLabel = escapeEmailHtml(brandConfig.communications.supportLabel);
  const supportEmail = (input.supportEmail ?? brandConfig.contact.supportEmail).trim();
  const safeSupportEmail = escapeEmailHtml(supportEmail);
  const ctaLabel = escapeEmailHtml(input.ctaLabel ?? `Open ${brandConfig.name}`);
  const ctaHref = escapeEmailHtml(input.ctaHref ?? getCanonicalSiteUrl());

  return [
    `<!DOCTYPE html>`,
    `<html lang="en">`,
    `<body style="margin:0;padding:16px;background-color:${bg};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#18181B">`,
    `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E4E4E7;border-radius:12px">`,
    `<tr><td style="padding:24px 24px 12px">`,
    `<p style="margin:0 0 10px;font-weight:800;font-size:15px;letter-spacing:0.04em;color:${accent}">${brandName}</p>`,
    `<h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#18181B">${escapeEmailHtml(input.headline)}</h1>`,
    `<p style="margin:0 0 20px;font-size:15px;line-height:1.55;color:#27272A">${escapeEmailHtml(input.detail)}</p>`,
    `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:8px;background-color:${accent}">`,
    `<a href="${ctaHref}" style="display:inline-block;padding:12px 20px;font-size:14px;font-weight:700;color:#FFFFFF;text-decoration:none">${ctaLabel}</a>`,
    `</td></tr></table>`,
    `</td></tr>`,
    `<tr><td style="padding:16px 24px 24px;border-top:1px solid #E4E4E7;font-size:12px;line-height:1.5;color:#52525B">`,
    `<p style="margin:0"><strong>${brandName}</strong> — ${tagline}<br />${supporting}<br />${supportLabel}: <a href="mailto:${safeSupportEmail}" style="color:${accent};text-decoration:underline">${safeSupportEmail}</a></p>`,
    `</td></tr>`,
    `</table>`,
    `</body>`,
    `</html>`,
  ].join("");
}
