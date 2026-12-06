// src/server/adapters/notifications/email-provider.ts
// Provider-agnostic email router selecting Brevo primary (300/day free) with runtime Resend failover.
import "server-only";

import { getServerEnv } from "@/config/env.server";

import { sendViaBrevoEmail } from "./brevo.adapter";
import { sendResendEmail } from "./resend.adapter";

import type { NotificationDeliveryResult } from "./resend.adapter";

export type EmailProviderName = "brevo" | "resend";

export interface EmailSendRequest {
  readonly to: string;
  readonly subject: string;
  readonly html: string;
  readonly text?: string | undefined;
}

export interface EmailProvider {
  readonly name: EmailProviderName;
  send(request: EmailSendRequest): Promise<NotificationDeliveryResult>;
}

const brevoEmailProvider: EmailProvider = {
  name: "brevo",
  send: (request) => sendViaBrevoEmail(request),
};

const resendEmailProvider: EmailProvider = {
  name: "resend",
  send: (request) => sendResendEmail(request),
};

/**
 * Selects the primary email provider: Brevo when `BREVO_API_KEY` is configured,
 * otherwise Resend when `RESEND_API_KEY` is configured.
 */
export function resolveEmailProvider(): EmailProvider | null {
  const env = getServerEnv();
  if (env.BREVO_API_KEY?.trim()) {
    return brevoEmailProvider;
  }
  if (env.RESEND_API_KEY?.trim()) {
    return resendEmailProvider;
  }
  return null;
}

/**
 * Dispatches a single transactional email via Brevo first, failing over automatically at runtime
 * to Resend if Brevo fails (including 402/403/429/5xx/timeouts) and `RESEND_API_KEY` is set.
 */
export async function sendTransactionalEmail(
  request: EmailSendRequest
): Promise<NotificationDeliveryResult> {
  const env = getServerEnv();
  const hasBrevo = Boolean(env.BREVO_API_KEY?.trim());
  const hasResend = Boolean(env.RESEND_API_KEY?.trim());

  if (!hasBrevo && !hasResend) {
    return {
      delivered: false,
      permanent: false,
      error: "No transactional email provider (Brevo or Resend) is configured.",
    };
  }

  if (hasBrevo) {
    const brevoRes = await sendViaBrevoEmail(request);
    if (brevoRes.delivered || !hasResend) {
      return brevoRes;
    }

    process.stderr.write(
      `[email-provider] brevo_failover_to_resend permanent=${String(Boolean(brevoRes.permanent))} reason=${(brevoRes.error ?? "unknown").slice(0, 120)}\n`
    );
    const resendRes = await sendResendEmail(request);
    if (resendRes.delivered) {
      return resendRes;
    }

    return {
      delivered: false,
      permanent: Boolean(brevoRes.permanent) && Boolean(resendRes.permanent),
      error:
        `Brevo failed (${brevoRes.error ?? "unknown"}); Resend failover failed (${resendRes.error ?? "unknown"})`.slice(
          0,
          450
        ),
    };
  }

  return sendResendEmail(request);
}
