// src/server/adapters/notifications/email-provider.ts
// Provider-agnostic email router selecting Brevo primary (300/day free) with Resend fallback.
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
 * Selects the active email provider: Brevo primary when `BREVO_API_KEY` is configured,
 * falling back cleanly to Resend when only `RESEND_API_KEY` is configured.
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

/** Dispatches a single transactional email via the resolved `EmailProvider`. */
export async function sendTransactionalEmail(
  request: EmailSendRequest
): Promise<NotificationDeliveryResult> {
  const provider = resolveEmailProvider();
  if (!provider) {
    return {
      delivered: false,
      permanent: false,
      error: "No transactional email provider (Brevo or Resend) is configured.",
    };
  }
  return provider.send(request);
}
