// src/features/notifications/use-realtime-notifications.ts
// Visibility-aware Supabase Realtime + REST inbox hook minimizing concurrent Free-tier WS connections.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { routes } from "@/config/routes";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

import type { NotificationItemView } from "@/lib/domain/notifications.types";

export interface UseRealtimeNotificationsOptions {
  readonly userId?: string | null | undefined;
  readonly enabled: boolean;
  readonly keepAliveInBackground?: boolean | undefined;
  readonly initialItems?: readonly NotificationItemView[] | undefined;
  readonly initialUnreadCount?: number | undefined;
}

function getIsPageVisible(): boolean {
  if (typeof document === "undefined") return true;
  return document.visibilityState !== "hidden";
}

async function fetchUnreadSummary(): Promise<{
  readonly unreadCount?: number;
  readonly notifications?: readonly NotificationItemView[];
} | null> {
  try {
    const res = await fetch(routes.api.notificationsUnread, {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      readonly unreadCount?: unknown;
      readonly notifications?: unknown;
    };
    return {
      ...(typeof body.unreadCount === "number" ? { unreadCount: body.unreadCount } : {}),
      ...(Array.isArray(body.notifications)
        ? { notifications: body.notifications as NotificationItemView[] }
        : {}),
    };
  } catch {
    return null;
  }
}

/**
 * Fetches `/api/notifications/unread` and maintains a visibility-aware Supabase Realtime channel
 * on `notifications:user_id=eq.${userId}`, closing immediately when hidden (unless `keepAliveInBackground`)
 * and catching up silently when the tab becomes visible again.
 */
export function useRealtimeNotifications({
  userId,
  enabled,
  keepAliveInBackground = false,
  initialItems = [],
  initialUnreadCount = 0,
}: UseRealtimeNotificationsOptions) {
  const [notifications, setNotifications] = useState<readonly NotificationItemView[]>(initialItems);
  const [unreadCount, setUnreadCount] = useState<number>(initialUnreadCount);
  const [hasLoaded, setHasLoaded] = useState(initialItems.length > 0);
  const [isMutating, setIsMutating] = useState(false);
  const [isVisible, setIsVisible] = useState<boolean>(getIsPageVisible);
  const prevVisibleRef = useRef<boolean>(getIsPageVisible());

  const active = Boolean(enabled && userId);

  const refresh = useCallback(async () => {
    if (!active) return;
    const data = await fetchUnreadSummary();
    if (data) {
      if (data.unreadCount !== undefined) setUnreadCount(data.unreadCount);
      if (data.notifications !== undefined) setNotifications(data.notifications);
    }
    setHasLoaded(true);
  }, [active]);

  useEffect(() => {
    if (!active || (!keepAliveInBackground && !isVisible)) return;
    let cancelled = false;
    void fetchUnreadSummary().then((data) => {
      if (cancelled) return;
      if (data) {
        if (data.unreadCount !== undefined) setUnreadCount(data.unreadCount);
        if (data.notifications !== undefined) setNotifications(data.notifications);
      }
      setHasLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [active, keepAliveInBackground, isVisible]);

  useEffect(() => {
    if (!active || keepAliveInBackground || typeof document === "undefined") return;

    const handleVisibilityChange = () => {
      const nextVisible = document.visibilityState !== "hidden";
      const wasHidden = !prevVisibleRef.current;
      prevVisibleRef.current = nextVisible;
      setIsVisible(nextVisible);
      if (nextVisible && wasHidden) {
        void refresh();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [active, keepAliveInBackground, refresh]);

  useEffect(() => {
    if (!active || !userId || (!keepAliveInBackground && !isVisible)) return;

    let supabase: ReturnType<typeof createBrowserSupabaseClient> | null = null;
    try {
      supabase = createBrowserSupabaseClient();
    } catch {
      return;
    }

    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${userId}`,
        },
        () => {
          void refresh();
        }
      )
      .subscribe();

    return () => {
      if (supabase) {
        void supabase.removeChannel(channel);
      }
    };
  }, [active, userId, keepAliveInBackground, isVisible, refresh]);

  const markRead = useCallback(
    async (notificationId: string) => {
      const target = notifications.find((item) => item.id === notificationId);
      if (!target || target.readAt !== null) return;

      const nowIso = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((item) => (item.id === notificationId ? { ...item, readAt: nowIso } : item))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));

      try {
        const res = await fetch(routes.api.notificationsUnread, {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "mark_read", notificationId }),
        });
        if (!res.ok) {
          void refresh();
        }
      } catch {
        void refresh();
      }
    },
    [notifications, refresh]
  );

  const markAllRead = useCallback(async () => {
    if (unreadCount === 0 && notifications.every((item) => item.readAt !== null)) return;
    const nowIso = new Date().toISOString();
    setIsMutating(true);
    setNotifications((prev) =>
      prev.map((item) => (item.readAt === null ? { ...item, readAt: nowIso } : item))
    );
    setUnreadCount(0);

    try {
      const res = await fetch(routes.api.notificationsUnread, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_all_read" }),
      });
      if (!res.ok) {
        void refresh();
      }
    } catch {
      void refresh();
    } finally {
      setIsMutating(false);
    }
  }, [unreadCount, notifications, refresh]);

  return {
    notifications: active ? notifications : [],
    unreadCount: active ? unreadCount : 0,
    isLoading: active && !hasLoaded && notifications.length === 0,
    isMutating,
    refresh,
    markRead,
    markAllRead,
  };
}
