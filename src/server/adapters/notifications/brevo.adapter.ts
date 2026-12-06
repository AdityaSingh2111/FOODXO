// src/server/adapters/notifications/brevo.adapter.ts
// Native-fetch transactional email HTTP adapter for the Brevo Transactional Email API (v3).
import "server-only";

import { z } from "zod";

import { brandConfig } from "@/config/brand";
import { getServerEnv } from "@/config/env.server";

import type { NotificationDeliveryResult } from "./resend.adapter";

export interface BrevoEmailRequest {
  readonly to: string;
  readonly subject: string;
  readonly html: string;
  readonly text?: string | undefined;
}

const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";
const REQUEST_TIMEOUT_MS = 10_000;

const brevoSuccessSchema = z.object({
  messageId: z.string().optional(),
});

const brevoErrorSchema = z.object({
  message: z.string().optional(),
  code: z.string().optional(),
});

async function safeParseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function isRetriableStatus(status: number): boolean {
  return status === 402 || status === 408 || status === 429 || status >= 500;
}

/**
 * Sends a transactional email through Brevo's HTTP v3 SMTP API with a 10s timeout.
 * Separates transient (`408`/`429`/`5xx`/network) failures from permanent (`400`/`401`/`403`) errors.
 */
export async function sendViaBrevoEmail(
  input: BrevoEmailRequest
): Promise<NotificationDeliveryResult> {
  const env = getServerEnv();
  const apiKey = env.BREVO_API_KEY?.trim();
  if (!apiKey) {
    return {
      delivered: false,
      permanent: false,
      error: "Brevo API credentials are not configured.",
    };
  }

  const fromEmail =
    env.EMAIL_FROM_ADDRESS?.trim() ||
    env.RESEND_FROM_EMAIL?.trim() ||
    brandConfig.contact.noReplyEmail;
  const replyToEmail = env.EMAIL_REPLY_TO?.trim() || brandConfig.contact.supportEmail;

  try {
    const response = await fetch(BREVO_API_URL, {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: {
          name: brandConfig.communications.emailSenderName,
          email: fromEmail,
        },
        to: [{ email: input.to }],
        replyTo: {
          email: replyToEmail,
          name: brandConfig.communications.supportLabel,
        },
        subject: input.subject,
        htmlContent: input.html,
        ...(input.text !== undefined ? { textContent: input.text } : {}),
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const payload = await safeParseJson(response);

    if (response.ok) {
      const parsed = brevoSuccessSchema.safeParse(payload);
      return {
        delivered: true,
        ...(parsed.success && parsed.data.messageId ? { providerId: parsed.data.messageId } : {}),
      };
    }

    const parsedErr = brevoErrorSchema.safeParse(payload);
    const reason =
      parsedErr.success && parsedErr.data.message
        ? parsedErr.data.message.slice(0, 200)
        : `HTTP ${String(response.status)}`;

    return {
      delivered: false,
      permanent: !isRetriableStatus(response.status),
      error: `Brevo rejected request (${String(response.status)}): ${reason}`,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message.slice(0, 200) : "Network error";
    return {
      delivered: false,
      permanent: false,
      error: `Brevo transport failure: ${message}`,
    };
  }
}
