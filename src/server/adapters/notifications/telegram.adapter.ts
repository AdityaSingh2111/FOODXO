// src/server/adapters/notifications/telegram.adapter.ts
// Lightweight native-fetch HTTP adapter for operational alerts via the Telegram Bot API.
import "server-only";

import { z } from "zod";

import { getServerEnv } from "@/config/env.server";

import type { NotificationDeliveryResult } from "./resend.adapter";

export interface TelegramMessageRequest {
  readonly chatId: string;
  readonly text: string;
}

const REQUEST_TIMEOUT_MS = 8000;

const telegramResponseSchema = z.object({
  ok: z.boolean().optional(),
  description: z.string().optional(),
  result: z
    .object({
      message_id: z.number().optional(),
    })
    .optional(),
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
 * Dispatches an alert message via the Telegram Bot API with an 8s abort timeout.
 */
export async function sendTelegramMessage(
  input: TelegramMessageRequest
): Promise<NotificationDeliveryResult> {
  const botToken = getServerEnv().TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) {
    return {
      delivered: false,
      permanent: false,
      error: "Telegram bot token is not configured.",
    };
  }

  const trimmedChatId = input.chatId.trim();
  if (!trimmedChatId) {
    return {
      delivered: false,
      permanent: true,
      error: "Telegram chatId is empty.",
    };
  }

  const endpoint = `https://api.telegram.org/bot${botToken}/sendMessage`;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        chat_id: trimmedChatId,
        text: input.text,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const payload = await safeParseJson(response);
    const parsed = telegramResponseSchema.safeParse(payload);

    if (response.ok && (!parsed.success || parsed.data.ok !== false)) {
      const messageId = parsed.success ? parsed.data.result?.message_id : undefined;
      return {
        delivered: true,
        ...(messageId !== undefined ? { providerId: String(messageId) } : {}),
      };
    }

    const description =
      parsed.success && parsed.data.description
        ? parsed.data.description.slice(0, 200)
        : `HTTP ${String(response.status)}`;

    return {
      delivered: false,
      permanent: !isRetriableHttpStatus(response.status),
      error: `Telegram API failure (${String(response.status)}): ${description}`,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message.slice(0, 200) : "Network error";
    return {
      delivered: false,
      permanent: false,
      error: `Telegram transport failure: ${message}`,
    };
  }
}
