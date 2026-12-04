// src/features/notifications/realtime-notification-api.ts
// REST inbox fetch/mutation helpers and serialized Realtime store types.
"use client";

import { routes } from "@/config/routes";

import type { NotificationItemView } from "@/lib/domain/notifications.types";
import type { BrowserSupabaseClient } from "@/lib/supabase/browser";
import type { RealtimeChannel } from "@supabase/supabase-js";

export interface NotificationStoreSnapshot {
  readonly notifications: readonly NotificationItemView[];
  readonly unreadCount: number;
  readonly hasLoaded: boolean;
  readonly isMutating: boolean;
}

export interface NotificationConsumer {
  readonly keepAliveInBackground: boolean;
}

export interface NotificationUserStore {
  readonly userId: string;
  readonly channelTopic: string;
  snapshot: NotificationStoreSnapshot;
  readonly listeners: Set<() => void>;
  readonly consumers: Map<symbol, NotificationConsumer>;
  supabase: BrowserSupabaseClient | null;
  channel: RealtimeChannel | null;
  channelOpQueue: Promise<void>;
  inFlightFetch: Promise<void> | null;
  pendingRefresh: boolean;
}

export const EMPTY_NOTIFICATION_SNAPSHOT: NotificationStoreSnapshot = {
  notifications: [],
  unreadCount: 0,
  hasLoaded: false,
  isMutating: false,
};

/** Pushes an immutable store snapshot update to all mounted hook subscribers. */
export function updateNotificationSnapshot(
  store: NotificationUserStore,
  patch: Partial<NotificationStoreSnapshot>
): void {
  store.snapshot = { ...store.snapshot, ...patch };
  for (const listener of store.listeners) {
    listener();
  }
}

/** Fetches unread count and latest items from `/api/notifications/unread`, degrading safely to null. */
export async function fetchUnreadSummary(): Promise<{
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

/** Refreshes `store` in-flight deduplicated mode so rapid Realtime events coalesce cleanly. */
export async function refreshNotificationStore(
  store: NotificationUserStore,
  options: { readonly force?: boolean } = {}
): Promise<void> {
  if (store.consumers.size === 0) return;
  if (store.inFlightFetch) {
    if (options.force) {
      store.pendingRefresh = true;
    }
    return store.inFlightFetch;
  }

  const run = (async () => {
    try {
      do {
        store.pendingRefresh = false;
        const data = await fetchUnreadSummary();
        if (store.consumers.size === 0) return;
        updateNotificationSnapshot(store, {
          ...(data?.unreadCount !== undefined ? { unreadCount: data.unreadCount } : {}),
          ...(data?.notifications !== undefined ? { notifications: data.notifications } : {}),
          hasLoaded: true,
        });
      } while (store.pendingRefresh && store.consumers.size > 0);
    } finally {
      store.inFlightFetch = null;
    }
  })();

  store.inFlightFetch = run;
  return run;
}

/** Optimistically marks one notification read and syncs state with `/api/notifications/unread`. */
export async function markStoreNotificationRead(
  store: NotificationUserStore,
  notificationId: string
): Promise<void> {
  const target = store.snapshot.notifications.find((item) => item.id === notificationId);
  if (!target || target.readAt !== null) return;

  const nowIso = new Date().toISOString();
  updateNotificationSnapshot(store, {
    notifications: store.snapshot.notifications.map((item) =>
      item.id === notificationId ? { ...item, readAt: nowIso } : item
    ),
    unreadCount: Math.max(0, store.snapshot.unreadCount - 1),
  });

  try {
    const res = await fetch(routes.api.notificationsUnread, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_read", notificationId }),
    });
    if (!res.ok) {
      void refreshNotificationStore(store, { force: true });
    }
  } catch {
    void refreshNotificationStore(store, { force: true });
  }
}

/** Optimistically marks all notifications read and reconciles with `/api/notifications/unread`. */
export async function markAllStoreNotificationsRead(store: NotificationUserStore): Promise<void> {
  if (
    store.snapshot.unreadCount === 0 &&
    store.snapshot.notifications.every((item) => item.readAt !== null)
  ) {
    return;
  }

  const nowIso = new Date().toISOString();
  updateNotificationSnapshot(store, {
    isMutating: true,
    notifications: store.snapshot.notifications.map((item) =>
      item.readAt === null ? { ...item, readAt: nowIso } : item
    ),
    unreadCount: 0,
  });

  try {
    const res = await fetch(routes.api.notificationsUnread, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_all_read" }),
    });
    if (!res.ok) {
      void refreshNotificationStore(store, { force: true });
    }
  } catch {
    void refreshNotificationStore(store, { force: true });
  } finally {
    updateNotificationSnapshot(store, { isMutating: false });
  }
}
