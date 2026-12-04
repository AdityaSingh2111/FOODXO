// src/features/notifications/use-realtime-notifications.ts
// Visibility-aware hook connecting Bell triggers to the shared idle-deferred Realtime notification store.
"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

import {
  EMPTY_NOTIFICATION_SNAPSHOT,
  markAllStoreNotificationsRead,
  markStoreNotificationRead,
  refreshNotificationStore,
  type NotificationStoreSnapshot,
} from "@/features/notifications/realtime-notification-api";
import {
  getOrCreateNotificationStore,
  hasActiveRealtimeConsumer,
  resetRealtimeNotificationStoresForTests,
  scheduleChannelReconcile,
  syncNotificationVisibilityListener,
} from "@/features/notifications/realtime-notification-store";
import { scheduleIdleWork } from "@/lib/utils/idle-callback";

import type { NotificationItemView } from "@/lib/domain/notifications.types";

export { resetRealtimeNotificationStoresForTests };

export interface UseRealtimeNotificationsOptions {
  readonly userId?: string | null | undefined;
  readonly enabled: boolean;
  readonly keepAliveInBackground?: boolean | undefined;
  readonly initialItems?: readonly NotificationItemView[] | undefined;
  readonly initialUnreadCount?: number | undefined;
}

/**
 * Deferring initial `/api/notifications/unread` fetch and Supabase Realtime socket startup
 * until browser idle prevents network contention during first paint and StrictMode cleanup.
 */
export function useRealtimeNotifications({
  userId,
  enabled,
  keepAliveInBackground = false,
  initialItems = [],
  initialUnreadCount = 0,
}: UseRealtimeNotificationsOptions) {
  const active = Boolean(enabled && userId);
  const isBrowser = typeof window !== "undefined";
  const initialSeedRef = useRef({ initialItems, initialUnreadCount });
  // Never allocate per-user stores during Node SSR passes, preventing cross-request state retention.
  const store =
    isBrowser && active && userId
      ? getOrCreateNotificationStore(userId, initialItems, initialUnreadCount)
      : null;

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!store) return () => {};
      store.listeners.add(onStoreChange);
      return () => {
        store.listeners.delete(onStoreChange);
      };
    },
    [store]
  );

  const getSnapshot = useCallback(
    (): NotificationStoreSnapshot => (store ? store.snapshot : EMPTY_NOTIFICATION_SNAPSHOT),
    [store]
  );

  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY_NOTIFICATION_SNAPSHOT);

  useEffect(() => {
    if (!active || !userId) return;
    const activeStore = getOrCreateNotificationStore(
      userId,
      initialSeedRef.current.initialItems,
      initialSeedRef.current.initialUnreadCount
    );
    const consumerId = Symbol();
    const wasActive = hasActiveRealtimeConsumer(activeStore);
    activeStore.consumers.set(consumerId, { keepAliveInBackground });
    syncNotificationVisibilityListener();

    const cancelIdle = scheduleIdleWork(() => {
      if (activeStore.consumers.size === 0) return;
      if (
        (!wasActive && hasActiveRealtimeConsumer(activeStore)) ||
        (!activeStore.snapshot.hasLoaded && !activeStore.inFlightFetch)
      ) {
        if (hasActiveRealtimeConsumer(activeStore)) {
          void refreshNotificationStore(activeStore);
        }
      }
      scheduleChannelReconcile(activeStore);
    });

    return () => {
      cancelIdle();
      activeStore.consumers.delete(consumerId);
      syncNotificationVisibilityListener();
      if (activeStore.channel) {
        scheduleChannelReconcile(activeStore);
      }
    };
  }, [active, userId, keepAliveInBackground]);

  const refresh = useCallback(async () => {
    if (!active || !userId) return;
    await refreshNotificationStore(getOrCreateNotificationStore(userId), { force: true });
  }, [active, userId]);

  const markRead = useCallback(
    async (notificationId: string) => {
      if (!active || !userId) return;
      await markStoreNotificationRead(getOrCreateNotificationStore(userId), notificationId);
    },
    [active, userId]
  );

  const markAllRead = useCallback(async () => {
    if (!active || !userId) return;
    await markAllStoreNotificationsRead(getOrCreateNotificationStore(userId));
  }, [active, userId]);

  return {
    notifications: active ? snapshot.notifications : [],
    unreadCount: active ? snapshot.unreadCount : 0,
    isLoading: active && !snapshot.hasLoaded && snapshot.notifications.length === 0,
    isMutating: active ? snapshot.isMutating : false,
    refresh,
    markRead,
    markAllRead,
  };
}
