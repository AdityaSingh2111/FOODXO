// src/server/domains/notifications/notification-bus.helpers.ts
// Pure preference-gating, deduplication key normalization, and view-mapper helpers for notification-bus.service.
import "server-only";

import {
  parseNotificationCategory,
  sanitizeInternalActionUrl,
} from "@/lib/domain/notifications.types";

import type { NotificationCategory, NotificationItemView } from "@/lib/domain/notifications.types";
import type { Tables } from "@/server/data/database.types";
import type { NotificationSummaryRow } from "@/server/data/repositories";

export function mapNotificationRow(row: NotificationSummaryRow): NotificationItemView {
  return {
    id: row.id,
    category: parseNotificationCategory(row.category),
    title: row.title,
    body: row.body,
    actionUrl: sanitizeInternalActionUrl(row.action_url),
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

export function normalizeOutboxKey(dedupeKey: string, explicitKey?: string): string {
  const custom = explicitKey?.trim();
  const base = custom && custom.length > 0 ? custom : `email:${dedupeKey.trim()}`;
  return base.length >= 8 ? base.slice(0, 160) : base.padEnd(8, "0");
}

export function resolveCategoryAllowed(
  category: NotificationCategory,
  prefs: Tables<"notification_preferences"> | null,
  mandatoryTransactional = false
): { readonly allowed: boolean; readonly reason?: string } {
  if (!prefs) {
    return category === "marketing"
      ? { allowed: false, reason: "marketing_opt_out" }
      : { allowed: true };
  }
  if (category === "marketing" && !prefs.marketing_opt_in) {
    return { allowed: false, reason: "marketing_opt_out" };
  }
  if (mandatoryTransactional && category !== "marketing") {
    return { allowed: true };
  }
  if (category === "order" && !prefs.order_updates) {
    return { allowed: false, reason: "order_updates_disabled" };
  }
  if (category === "subscription" && !prefs.subscription_updates) {
    return { allowed: false, reason: "subscription_updates_disabled" };
  }
  return { allowed: true };
}
