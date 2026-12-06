// src/server/adapters/notifications/dead-letter-alert.ts
// Cycle-free best-effort admin alert emitted when notification_outbox rows permanently fail.
import "server-only";

import { getServerEnv } from "@/config/env.server";
import { routes } from "@/config/routes";
import { listActiveAdminUserIds, upsertInAppNotification } from "@/server/data/repositories";

import { sendTelegramMessage } from "./telegram.adapter";
import { buildTelegramMessage } from "./templates";

import type { Json, Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/**
 * Alerts active admins via in-app + Telegram when an outbox row permanently fails.
 * Skips `admin_ops` / `admin_ops_alert` rows and never re-enqueues into `notification_outbox`
 * to prevent infinite failure loops and circular imports with `notification-bus.service`.
 */
export async function notifyDeadLetterOutboxFailure(
  db: TypedSupabaseClient,
  row: Tables<"notification_outbox">,
  errorMessage: string
): Promise<void> {
  if (
    row.channel === "telegram" ||
    row.recipient === "admin_ops" ||
    row.template_key === "admin_ops_alert"
  ) {
    return;
  }

  const title = `Dead-letter notification failed (${row.channel})`;
  const body = `Outbox template "${row.template_key}" permanently failed after ${String(row.attempts)} attempt(s): ${errorMessage.slice(0, 200)}`;

  const chatId = getServerEnv().TELEGRAM_ADMIN_CHAT_ID?.trim();
  if (chatId) {
    const payload = {
      severity: "critical",
      title,
      body,
      action_url: routes.admin.dashboard,
    } as NonNullable<Json>;
    await sendTelegramMessage({
      chatId,
      text: buildTelegramMessage("admin_ops_alert", payload),
    }).catch(() => undefined);
  }

  try {
    const adminIds = await listActiveAdminUserIds(db);
    for (const adminId of adminIds) {
      await upsertInAppNotification(db, {
        userId: adminId,
        category: "admin",
        title: title.slice(0, 160),
        body: body.slice(0, 600),
        actionUrl: routes.admin.dashboard,
        dedupeKey: `outbox-dlq:${row.id}:${adminId}`.slice(0, 160),
        metadata: {
          severity: "critical",
          outbox_id: row.id,
          channel: row.channel,
          template_key: row.template_key,
        },
      }).catch(() => undefined);
    }
  } catch {
    // Non-blocking: dead-letter alerting must never fail outbox status updates.
  }
}
