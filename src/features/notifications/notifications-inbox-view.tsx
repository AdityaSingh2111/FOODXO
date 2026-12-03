// src/features/notifications/notifications-inbox-view.tsx
// Full-page notification history & filter inbox rendered at /notifications.
"use client";

import { CheckCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Badge, Button, Card, CardContent, EmptyState } from "@/components/ui";
import { CATEGORY_LABELS, formatNotificationAge } from "@/features/notifications/notification-meta";
import { sanitizeInternalActionUrl } from "@/lib/domain/notifications.types";
import { cn } from "@/lib/utils/cn";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/server/actions/notifications.actions";

import type { NotificationItemView } from "@/lib/domain/notifications.types";

export interface NotificationsInboxViewProps {
  readonly initialNotifications: readonly NotificationItemView[];
  readonly initialUnreadCount: number;
}

/** Authenticated `/notifications` inbox supporting All/Unread filtering and server-validated mark-read. */
export function NotificationsInboxView({
  initialNotifications,
  initialUnreadCount,
}: NotificationsInboxViewProps) {
  const [items, setItems] = useState<readonly NotificationItemView[]>(initialNotifications);
  const [unreadCount, setUnreadCount] = useState<number>(initialUnreadCount);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [isMutating, setIsMutating] = useState(false);

  const visibleItems = filter === "unread" ? items.filter((item) => item.readAt === null) : items;

  async function handleMarkRead(id: string) {
    const target = items.find((item) => item.id === id);
    if (!target || target.readAt !== null) return;
    const nowIso = new Date().toISOString();
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, readAt: nowIso } : item)));
    setUnreadCount((prev) => Math.max(0, prev - 1));
    await markNotificationReadAction(id);
  }

  async function handleMarkAllRead() {
    if (unreadCount === 0) return;
    setIsMutating(true);
    const nowIso = new Date().toISOString();
    setItems((prev) =>
      prev.map((item) => (item.readAt === null ? { ...item, readAt: nowIso } : item))
    );
    setUnreadCount(0);
    try {
      await markAllNotificationsReadAction();
    } finally {
      setIsMutating(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <div className="sr-only lg:not-sr-only lg:flex lg:items-center lg:justify-between lg:gap-4">
        <div>
          <h1 className="font-display text-text-primary text-2xl font-bold tracking-tight">
            Notifications
          </h1>
          <p className="text-text-secondary text-sm">
            Real-time order updates, UPI payment confirmations, tiffins, and refund activity.
          </p>
        </div>
        {unreadCount > 0 ? (
          <Button
            type="button"
            variant="outline"
            size="md"
            disabled={isMutating}
            onClick={() => void handleMarkAllRead()}
            className="gap-1.5"
          >
            <CheckCheck aria-hidden="true" className="size-4" />
            <span>Mark all read</span>
          </Button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Filter notifications" className="flex items-center gap-2">
          <Button
            type="button"
            role="tab"
            aria-selected={filter === "all"}
            variant={filter === "all" ? "primary" : "outline"}
            size="md"
            onClick={() => setFilter("all")}
          >
            All ({items.length})
          </Button>
          <Button
            type="button"
            role="tab"
            aria-selected={filter === "unread"}
            variant={filter === "unread" ? "primary" : "outline"}
            size="md"
            onClick={() => setFilter("unread")}
          >
            Unread ({unreadCount})
          </Button>
        </div>

        {unreadCount > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="md"
            disabled={isMutating}
            onClick={() => void handleMarkAllRead()}
            className="gap-1.5 lg:hidden"
          >
            <CheckCheck aria-hidden="true" className="size-4" />
            <span>Mark all read</span>
          </Button>
        ) : null}
      </div>

      {visibleItems.length === 0 ? (
        <EmptyState
          title={filter === "unread" ? "No unread notifications" : "No notifications yet"}
          description={
            filter === "unread"
              ? "Everything in your inbox has been read."
              : "Order updates, tiffin schedule changes, and refund activity will appear here."
          }
        />
      ) : (
        <div className="space-y-3">
          {visibleItems.map((item) => {
            const isUnread = item.readAt === null;
            const safeUrl = sanitizeInternalActionUrl(item.actionUrl);

            return (
              <Card
                key={item.id}
                className={cn(
                  "transition-colors",
                  isUnread && "border-primary/30 bg-primary-subtle/15"
                )}
              >
                <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <Badge variant={isUnread ? "accent" : "neutral"}>
                        {CATEGORY_LABELS[item.category]}
                      </Badge>
                      <span className="text-text-tertiary text-xs">
                        {formatNotificationAge(item.createdAt)}
                      </span>
                      {isUnread ? (
                        <span className="text-primary text-xs font-semibold">Unread</span>
                      ) : null}
                    </div>
                    <h2 className="text-text-primary text-sm font-semibold">{item.title}</h2>
                    <p className="text-text-secondary text-sm leading-relaxed">{item.body}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {isUnread ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="md"
                        onClick={() => void handleMarkRead(item.id)}
                      >
                        Mark read
                      </Button>
                    ) : null}
                    {safeUrl ? (
                      <Button asChild variant="outline" size="md">
                        <Link
                          href={safeUrl}
                          onClick={() => {
                            if (isUnread) void handleMarkRead(item.id);
                          }}
                        >
                          Open
                        </Link>
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
