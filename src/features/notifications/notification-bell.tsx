// src/features/notifications/notification-bell.tsx
// Accessible 44px header Bell trigger with tabular unread badge, SR live count, and NotificationSheet.
"use client";

import { Bell } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";

import { useRealtimeNotifications } from "@/features/notifications/use-realtime-notifications";
import { cn } from "@/lib/utils/cn";

const NotificationSheet = dynamic(
  () => import("@/features/notifications/notification-sheet").then((mod) => mod.NotificationSheet),
  { ssr: false, loading: () => null }
);

export interface NotificationBellProps {
  /** Authenticated user's profile/auth UUID powering Realtime filtering & inbox fetch. */
  readonly userId: string;
  /** Disables tab-blur teardown in Chef/Admin ops portals. */
  readonly keepAliveInBackground?: boolean | undefined;
  /** Removes trigger from focus order when mobile Row 1 header collapses. */
  readonly collapsed?: boolean | undefined;
  /** Optional wrapper classes (e.g. responsive breakpoint visibility). */
  readonly className?: string | undefined;
}

/**
 * Interactive 44px Bell control connected to the visibility-aware Realtime notification stream.
 */
export function NotificationBell({
  userId,
  keepAliveInBackground = false,
  collapsed = false,
  className,
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const { notifications, unreadCount, isLoading, isMutating, markRead, markAllRead } =
    useRealtimeNotifications({
      userId,
      enabled: Boolean(userId),
      keepAliveInBackground,
    });

  const badgeText = unreadCount > 9 ? "9+" : String(unreadCount);
  const ariaLabel =
    unreadCount > 0 ? `Notifications (${String(unreadCount)} unread)` : "Notifications";

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setHasOpened(true);
          setOpen(true);
        }}
        tabIndex={collapsed ? -1 : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel}
        data-testid="notification-bell-button"
        className={cn(
          "border-border-subtle bg-surface-muted text-text-primary hover:bg-surface-muted/80 focus-visible:outline-focus-ring relative inline-flex size-[var(--control-hit-size)] shrink-0 items-center justify-center rounded-full border shadow-xs transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.96] motion-reduce:transform-none",
          className
        )}
      >
        <Bell aria-hidden="true" className="size-4 shrink-0" />
        {unreadCount > 0 ? (
          <span
            aria-hidden="true"
            data-testid="notification-bell-badge"
            className="tabular-nums-currency bg-primary text-text-inverse ring-surface absolute -top-1 -right-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] leading-none font-bold ring-2"
          >
            {badgeText}
          </span>
        ) : null}
      </button>

      <span className="sr-only" aria-live="polite">
        {unreadCount > 0 ? `${String(unreadCount)} unread notifications` : ""}
      </span>

      {open || hasOpened ? (
        <NotificationSheet
          open={open}
          onOpenChange={setOpen}
          notifications={notifications}
          unreadCount={unreadCount}
          isLoading={isLoading}
          isMutating={isMutating}
          onMarkRead={(id) => void markRead(id)}
          onMarkAllRead={() => void markAllRead()}
        />
      ) : null}
    </>
  );
}
