// src/lib/domain/notifications.types.ts
// Pure client-safe contracts and internal deep-link sanitizers for the unified notification system.

export const NOTIFICATION_CATEGORIES = [
  "order",
  "subscription",
  "payment",
  "refund",
  "partner",
  "admin",
  "marketing",
  "system",
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export interface NotificationItemView {
  readonly id: string;
  readonly category: NotificationCategory;
  readonly title: string;
  readonly body: string;
  readonly actionUrl: string | null;
  readonly readAt: string | null;
  readonly createdAt: string;
}

export interface NotificationPreferenceView {
  readonly userId: string;
  readonly inAppEnabled: boolean;
  readonly emailEnabled: boolean;
  readonly pushEnabled: boolean;
  readonly orderUpdates: boolean;
  readonly subscriptionUpdates: boolean;
  readonly marketingOptIn: boolean;
}

export interface NotificationInboxSummary {
  readonly unreadCount: number;
  readonly notifications: readonly NotificationItemView[];
}

export interface DispatchNotificationInput {
  readonly userId: string;
  readonly category: NotificationCategory;
  readonly title: string;
  readonly body: string;
  readonly actionUrl?: string | null | undefined;
  readonly dedupeKey: string;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
  readonly sendEmail?: boolean | undefined;
  readonly emailTemplateKey?: string | undefined;
  readonly emailPayload?: Readonly<Record<string, unknown>> | undefined;
  readonly skipOutboxFlush?: boolean | undefined;
}

/**
 * Validates that an alert deep-link is strictly an internal app path (`/path`) so open-redirect
 * or unsafe URI schemes (`javascript:`, `//external`, `https://`) can never persist or render.
 */
export function sanitizeInternalActionUrl(rawUrl?: string | null): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0 || trimmed.length > 250) return null;
  if (trimmed.includes("\u0000") || trimmed.includes("\r") || trimmed.includes("\n")) return null;
  if (trimmed === "/") return "/";
  if (/^\/(?!\/|\\)/.test(trimmed)) return trimmed;
  return null;
}

/** Normalizes arbitrary DB category text into an approved `NotificationCategory`. */
export function parseNotificationCategory(value: string): NotificationCategory {
  if ((NOTIFICATION_CATEGORIES as readonly string[]).includes(value)) {
    return value as NotificationCategory;
  }
  return "system";
}
