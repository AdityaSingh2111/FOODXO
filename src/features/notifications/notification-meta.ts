// src/features/notifications/notification-meta.ts
// Category display helpers and relative timestamp formatting for NotificationSheet and /notifications.
import type { NotificationCategory } from "@/lib/domain/notifications.types";

export const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  order: "Order",
  subscription: "Tiffin",
  payment: "Payment",
  refund: "Refund",
  partner: "Partner",
  admin: "Ops",
  marketing: "Offers",
  system: "Update",
};

/** Formats an ISO timestamp into a concise relative string (e.g. "Just now", "5m ago", "2h ago"). */
export function formatNotificationAge(isoTimestamp: string, nowMs = Date.now()): string {
  const parsedMs = Date.parse(isoTimestamp);
  if (!Number.isFinite(parsedMs)) return "";

  const diffSeconds = Math.max(0, Math.floor((nowMs - parsedMs) / 1000));
  if (diffSeconds < 45) return "Just now";
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${String(diffMinutes)}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${String(diffHours)}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${String(diffDays)}d ago`;

  return new Date(parsedMs).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  });
}
