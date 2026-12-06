// src/server/adapters/notifications/resend.adapter.ts
// Lightweight native-fetch HTTP adapter for transactional emails via the Resend API.
import "server-only";

import { z } from "zod";

import { brandConfig } from "@/config/brand";
import { getServerEnv } from "@/config/env.server";

export interface ResendEmailRequest {
  readonly to: string;
  readonly subject: string;
  readonly html: string;
  readonly text?: string | undefined;
}

export interface NotificationDeliveryResult {
  readonly delivered: boolean;
  readonly providerId?: string | undefined;
  readonly permanent?: boolean | undefined;
  readonly error?: string | undefined;
}

const RESEND_API_URL = "https://api.resend.com/emails";
const REQUEST_TIMEOUT_MS = 8000;

const resendSuccessSchema = z.object({
  id: z.string().optional(),
});

const resendErrorSchema = z.object({
  message: z.string().optional(),
  name: z.string().optional(),
});

async function safeParseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function isRetriableHttpStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

/**
 * Sends a single transactional email using the Resend REST API with an 8s abort timeout.
 */
export async function sendResendEmail(
  input: ResendEmailRequest
): Promise<NotificationDeliveryResult> {
  const env = getServerEnv();
  const apiKey = env.RESEND_API_KEY?.trim();
  const fromEmail =
    env.RESEND_FROM_EMAIL?.trim() ||
    env.EMAIL_FROM_ADDRESS?.trim() ||
    brandConfig.contact.noReplyEmail;

  if (!apiKey) {
    return {
      delivered: false,
      permanent: false,
      error: "Resend API credentials are not configured.",
    };
  }

  const formattedFrom = fromEmail.includes("<")
    ? fromEmail
    : `${brandConfig.communications.emailSenderName} <${fromEmail}>`;
  const replyTo = env.EMAIL_REPLY_TO?.trim() || brandConfig.contact.supportEmail;

  try {
    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: formattedFrom,
        to: [input.to],
        reply_to: replyTo,
        subject: input.subject,
        html: input.html,
        ...(input.text !== undefined ? { text: input.text } : {}),
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const payload = await safeParseJson(response);

    if (response.ok) {
      const parsedSuccess = resendSuccessSchema.safeParse(payload);
      return {
        delivered: true,
        ...(parsedSuccess.success && parsedSuccess.data.id
          ? { providerId: parsedSuccess.data.id }
          : {}),
      };
    }

    const parsedError = resendErrorSchema.safeParse(payload);
    const reason =
      parsedError.success && parsedError.data.message
        ? parsedError.data.message.slice(0, 200)
        : `HTTP ${String(response.status)}`;

    return {
      delivered: false,
      permanent: !isRetriableHttpStatus(response.status),
      error: `Resend rejected request (${String(response.status)}): ${reason}`,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message.slice(0, 200) : "Network error";
    return {
      delivered: false,
      permanent: false,
      error: `Resend transport failure: ${message}`,
    };
  }
}
