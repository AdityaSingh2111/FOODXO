// src/features/notifications/notification-sheet.tsx
// Responsive notification feed drawer (BottomSheet < 640px, Dialog >= 640px) with 44px touch actions.
"use client";

import {
  Bell,
  CalendarDays,
  CheckCheck,
  ChefHat,
  CreditCard,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
} from "lucide-react";
import Link from "next/link";

import { Badge, Button, EmptyState, ResponsiveModal } from "@/components/ui";
import { routes } from "@/config/routes";
import { CATEGORY_LABELS, formatNotificationAge } from "@/features/notifications/notification-meta";
import { sanitizeInternalActionUrl } from "@/lib/domain/notifications.types";
import { cn } from "@/lib/utils/cn";

import type { NotificationCategory, NotificationItemView } from "@/lib/domain/notifications.types";

export interface NotificationSheetProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly notifications: readonly NotificationItemView[];
  readonly unreadCount: number;
  readonly isLoading: boolean;
  readonly isMutating: boolean;
  readonly onMarkRead: (id: string) => void;
  readonly onMarkAllRead: () => void;
}

const CATEGORY_ICONS: Record<NotificationCategory, typeof Bell> = {
  order: ShoppingBag,
  subscription: CalendarDays,
  payment: CreditCard,
  refund: RotateCcw,
  partner: ChefHat,
  admin: ShieldCheck,
  marketing: Bell,
  system: Bell,
};

/** Responsive modal displaying recent live alerts with read-state toggles and `/notifications` inbox link. */
export function NotificationSheet({
  open,
  onOpenChange,
  notifications,
  unreadCount,
  isLoading,
  isMutating,
  onMarkRead,
  onMarkAllRead,
}: NotificationSheetProps) {
  if (!open) return null;

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      title="Notifications"
      description={
        unreadCount > 0
          ? `${String(unreadCount)} unread ${unreadCount === 1 ? "alert" : "alerts"}`
          : "All caught up on order and tiffin updates."
      }
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          {unreadCount > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="md"
              disabled={isMutating}
              onClick={onMarkAllRead}
              className="gap-1.5"
            >
              <CheckCheck aria-hidden="true" className="size-4" />
              <span>Mark all read</span>
            </Button>
          ) : (
            <span className="text-text-tertiary text-xs">Updated automatically</span>
          )}

          <Button asChild variant="outline" size="md">
            <Link href={routes.customer.notifications} onClick={() => onOpenChange(false)}>
              View all
            </Link>
          </Button>
        </div>
      }
    >
      {isLoading && notifications.length === 0 ? (
        <p className="text-text-secondary py-6 text-center text-sm">Loading recent alerts…</p>
      ) : notifications.length === 0 ? (
        <EmptyState
          title="No notifications yet"
          description="Order status changes, UPI verifications, tiffin alerts, and refund updates will appear here."
          className="my-1"
        />
      ) : (
        <ul className="divide-border-subtle -mx-1 flex max-h-[55dvh] flex-col divide-y overflow-y-auto px-1">
          {notifications.map((item) => {
            const Icon = CATEGORY_ICONS[item.category];
            const isUnread = item.readAt === null;
            const safeUrl = sanitizeInternalActionUrl(item.actionUrl);

            const content = (
              <div className="flex w-full items-start gap-3">
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full border",
                    isUnread
                      ? "border-primary/25 bg-primary-subtle text-primary"
                      : "border-border-subtle bg-surface-muted text-text-secondary"
                  )}
                >
                  <Icon className="size-4" />
                </span>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Badge
                        variant={isUnread ? "accent" : "neutral"}
                        className="px-1.5 py-0 text-[10px]"
                      >
                        {CATEGORY_LABELS[item.category]}
                      </Badge>
                      <span className="text-text-tertiary text-xs">
                        {formatNotificationAge(item.createdAt)}
                      </span>
                    </div>
                    {isUnread ? (
                      <span
                        aria-label="Unread"
                        className="bg-primary size-2 shrink-0 rounded-full"
                      />
                    ) : null}
                  </div>
                  <p className="text-text-primary text-sm leading-snug font-semibold">
                    {item.title}
                  </p>
                  <p className="text-text-secondary line-clamp-2 text-xs leading-relaxed">
                    {item.body}
                  </p>
                </div>
              </div>
            );

            return (
              <li key={item.id} className="py-1.5">
                {safeUrl ? (
                  <Link
                    href={safeUrl}
                    onClick={() => {
                      if (isUnread) onMarkRead(item.id);
                      onOpenChange(false);
                    }}
                    className={cn(
                      "hover:bg-surface-muted/70 focus-visible:outline-focus-ring flex min-h-[var(--control-hit-size)] w-full rounded-[var(--radius-md)] p-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                      isUnread && "bg-primary-subtle/20"
                    )}
                  >
                    {content}
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (isUnread) onMarkRead(item.id);
                    }}
                    className={cn(
                      "hover:bg-surface-muted/70 focus-visible:outline-focus-ring flex min-h-[var(--control-hit-size)] w-full rounded-[var(--radius-md)] p-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                      isUnread && "bg-primary-subtle/20"
                    )}
                  >
                    {content}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </ResponsiveModal>
  );
}
