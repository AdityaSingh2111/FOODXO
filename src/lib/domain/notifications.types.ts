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

export const ADMIN_ALERT_SEVERITIES = ["info", "action_required", "critical"] as const;

export type AdminAlertSeverity = (typeof ADMIN_ALERT_SEVERITIES)[number];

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
  /** Optional explicit `notification_outbox.idempotency_key` overriding `email:<dedupeKey>`. */
  readonly emailIdempotencyKey?: string | undefined;
  readonly skipOutboxFlush?: boolean | undefined;
  /** Bypasses optional order/subscription preference suppression for mandatory financial/legal receipts. */
  readonly mandatoryTransactional?: boolean | undefined;
}

export interface AdminAlertInput extends Omit<DispatchNotificationInput, "userId"> {
  readonly severity?: AdminAlertSeverity | undefined;
  readonly sendTelegram?: boolean | undefined;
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

export const BROADCAST_SEGMENTS = [
  "all_opted_in",
  "locality_customers",
  "active_subscribers",
  "all_chefs",
  "single_user",
] as const;

export type BroadcastAudienceSegment = (typeof BROADCAST_SEGMENTS)[number];

export interface BroadcastCampaignView {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly actionUrl: string | null;
  readonly audienceSegment: BroadcastAudienceSegment | string;
  readonly audienceLocalityName: string | null;
  readonly status: string;
  readonly targetCount: number;
  readonly sentCount: number;
  readonly sentAt: string | null;
  readonly createdAt: string;
}

export interface SettingsSnapshotView {
  readonly userId: string;
  readonly email: string | null;
  readonly fullName: string | null;
  readonly phoneE164?: string | null | undefined;
  readonly isChef: boolean;
  readonly isAal2: boolean;
  readonly mfaEnrolled: boolean;
  readonly vapidPublicKey: string | null;
  readonly activePushDevices: number;
  readonly deletionRequestedAt: string | null;
  readonly deletionReason: string | null;
  readonly preferences: NotificationPreferenceView;
}
