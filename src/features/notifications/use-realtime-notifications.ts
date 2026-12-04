// src/features/notifications/use-realtime-notifications.ts
// Shared ref-counted Supabase Realtime + REST inbox store preventing duplicate channel subscriptions.
"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

import { routes } from "@/config/routes";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

import type { NotificationItemView } from "@/lib/domain/notifications.types";
import type { BrowserSupabaseClient } from "@/lib/supabase/browser";
import type { RealtimeChannel } from "@supabase/supabase-js";

export interface UseRealtimeNotificationsOptions {
  readonly userId?: string | null | undefined;
  readonly enabled: boolean;
  readonly keepAliveInBackground?: boolean | undefined;
  readonly initialItems?: readonly NotificationItemView[] | undefined;
  readonly initialUnreadCount?: number | undefined;
}

interface NotificationStoreSnapshot {
  readonly notifications: readonly NotificationItemView[];
  readonly unreadCount: number;
  readonly hasLoaded: boolean;
  readonly isMutating: boolean;
}

interface NotificationConsumer {
  readonly keepAliveInBackground: boolean;
}

interface NotificationUserStore {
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

const EMPTY_SNAPSHOT: NotificationStoreSnapshot = {
  notifications: [],
  unreadCount: 0,
  hasLoaded: false,
  isMutating: false,
};

const stores = new Map<string, NotificationUserStore>();
let visibilityListenerAttached = false;
let lastKnownVisible = true;

function getIsPageVisible(): boolean {
  if (typeof document === "undefined") return true;
  return document.visibilityState !== "hidden";
}

function emitStoreChange(store: NotificationUserStore): void {
  for (const listener of store.listeners) {
    listener();
  }
}

function updateStoreSnapshot(
  store: NotificationUserStore,
  patch: Partial<NotificationStoreSnapshot>
): void {
  store.snapshot = { ...store.snapshot, ...patch };
  emitStoreChange(store);
}

function hasActiveRealtimeConsumer(store: NotificationUserStore): boolean {
  if (store.consumers.size === 0) return false;
  const pageVisible = getIsPageVisible();
  for (const consumer of store.consumers.values()) {
    if (consumer.keepAliveInBackground || pageVisible) {
      return true;
    }
  }
  return false;
}

function getOrCreateStore(
  userId: string,
  initialItems?: readonly NotificationItemView[],
  initialUnreadCount?: number
): NotificationUserStore {
  let store = stores.get(userId);
  if (!store) {
    const hasSeededItems = Boolean(initialItems && initialItems.length > 0);
    store = {
      userId,
      channelTopic: `notifications:${userId}`,
      snapshot: {
        notifications: initialItems ?? [],
        unreadCount: initialUnreadCount ?? 0,
        hasLoaded: hasSeededItems,
        isMutating: false,
      },
      listeners: new Set(),
      consumers: new Map(),
      supabase: null,
      channel: null,
      channelOpQueue: Promise.resolve(),
      inFlightFetch: null,
      pendingRefresh: false,
    };
    stores.set(userId, store);
  }
  return store;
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

async function refreshStore(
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
        updateStoreSnapshot(store, {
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

async function safeRemoveChannel(
  supabase: BrowserSupabaseClient,
  channel: RealtimeChannel
): Promise<void> {
  try {
    await supabase.removeChannel(channel);
  } catch {
    // Best-effort teardown; never stall the serialized channel queue on socket disconnect errors.
  }
}

function findTopicChannel(
  supabase: BrowserSupabaseClient,
  channelTopic: string
): RealtimeChannel | undefined {
  if (typeof supabase.getChannels !== "function") return undefined;
  const realtimeTopic = `realtime:${channelTopic}`;
  return supabase
    .getChannels()
    .find((ch) => ch.topic === realtimeTopic || ch.topic === channelTopic);
}

function scheduleChannelReconcile(store: NotificationUserStore): void {
  // Serialize removeChannel and channel().on().subscribe() so StrictMode, dual headers, and
  // rapid route transitions never attach postgres_changes listeners to an already-subscribed channel.
  store.channelOpQueue = store.channelOpQueue
    .catch(() => undefined)
    .then(async () => {
      try {
        const shouldSubscribe = hasActiveRealtimeConsumer(store);

        if (!shouldSubscribe) {
          if (store.channel && store.supabase) {
            const activeChannel = store.channel;
            const activeClient = store.supabase;
            store.channel = null;
            store.supabase = null;
            await safeRemoveChannel(activeClient, activeChannel);
          }
          return;
        }

        if (store.channel) {
          return;
        }

        const supabase = createBrowserSupabaseClient();

        const stale = findTopicChannel(supabase, store.channelTopic);
        if (stale) {
          await safeRemoveChannel(supabase, stale);
        }

        if (!hasActiveRealtimeConsumer(store)) {
          return;
        }

        // If removeChannel returned without removing an active channel from the singleton socket,
        // adopt it instead of calling .on("postgres_changes", ...) after subscribe().
        const surviving = findTopicChannel(supabase, store.channelTopic);
        if (surviving && (surviving.state === "joining" || surviving.state === "joined")) {
          store.supabase = supabase;
          store.channel = surviving;
          return;
        }

        const channel = supabase
          .channel(store.channelTopic)
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "notifications",
              filter: `user_id=eq.${store.userId}`,
            },
            () => {
              void refreshStore(store, { force: true });
            }
          )
          .subscribe();

        store.supabase = supabase;
        store.channel = channel;
      } catch {
        // Keep queue settled so transient socket/env errors never surface as unhandled rejections.
      }
    });
}

function handleDocumentVisibilityChange(): void {
  const nextVisible = getIsPageVisible();
  if (nextVisible === lastKnownVisible) return;
  const wasHidden = !lastKnownVisible;
  lastKnownVisible = nextVisible;

  for (const store of stores.values()) {
    if (store.consumers.size === 0) continue;
    scheduleChannelReconcile(store);
    if (nextVisible && wasHidden && hasActiveRealtimeConsumer(store)) {
      void refreshStore(store);
    }
  }
}

function syncVisibilityListener(): void {
  if (typeof document === "undefined") return;
  let hasConsumers = false;
  for (const store of stores.values()) {
    if (store.consumers.size > 0) {
      hasConsumers = true;
      break;
    }
  }

  if (hasConsumers && !visibilityListenerAttached) {
    lastKnownVisible = getIsPageVisible();
    document.addEventListener("visibilitychange", handleDocumentVisibilityChange);
    visibilityListenerAttached = true;
  } else if (!hasConsumers && visibilityListenerAttached) {
    document.removeEventListener("visibilitychange", handleDocumentVisibilityChange);
    visibilityListenerAttached = false;
  }
}

async function markStoreNotificationRead(
  store: NotificationUserStore,
  notificationId: string
): Promise<void> {
  const target = store.snapshot.notifications.find((item) => item.id === notificationId);
  if (!target || target.readAt !== null) return;

  const nowIso = new Date().toISOString();
  updateStoreSnapshot(store, {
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
      void refreshStore(store, { force: true });
    }
  } catch {
    void refreshStore(store, { force: true });
  }
}

async function markAllStoreNotificationsRead(store: NotificationUserStore): Promise<void> {
  if (
    store.snapshot.unreadCount === 0 &&
    store.snapshot.notifications.every((item) => item.readAt !== null)
  ) {
    return;
  }

  const nowIso = new Date().toISOString();
  updateStoreSnapshot(store, {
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
      void refreshStore(store, { force: true });
    }
  } catch {
    void refreshStore(store, { force: true });
  } finally {
    updateStoreSnapshot(store, { isMutating: false });
  }
}

/**
 * Fetches `/api/notifications/unread` and maintains a shared, visibility-aware Supabase Realtime
 * channel on `notifications:user_id=eq.${userId}`, closing immediately when hidden (unless
 * `keepAliveInBackground`) and catching up silently when the tab becomes visible again.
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
      ? getOrCreateStore(userId, initialItems, initialUnreadCount)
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
    (): NotificationStoreSnapshot => (store ? store.snapshot : EMPTY_SNAPSHOT),
    [store]
  );

  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY_SNAPSHOT);

  useEffect(() => {
    if (!active || !userId) return;
    const activeStore = getOrCreateStore(
      userId,
      initialSeedRef.current.initialItems,
      initialSeedRef.current.initialUnreadCount
    );
    const consumerId = Symbol();
    const wasActive = hasActiveRealtimeConsumer(activeStore);
    activeStore.consumers.set(consumerId, { keepAliveInBackground });
    syncVisibilityListener();

    if (
      (!wasActive && hasActiveRealtimeConsumer(activeStore)) ||
      (!activeStore.snapshot.hasLoaded && !activeStore.inFlightFetch)
    ) {
      if (hasActiveRealtimeConsumer(activeStore)) {
        void refreshStore(activeStore);
      }
    }
    scheduleChannelReconcile(activeStore);

    return () => {
      activeStore.consumers.delete(consumerId);
      syncVisibilityListener();
      scheduleChannelReconcile(activeStore);
    };
  }, [active, userId, keepAliveInBackground]);

  const refresh = useCallback(async () => {
    if (!active || !userId) return;
    await refreshStore(getOrCreateStore(userId), { force: true });
  }, [active, userId]);

  const markRead = useCallback(
    async (notificationId: string) => {
      if (!active || !userId) return;
      await markStoreNotificationRead(getOrCreateStore(userId), notificationId);
    },
    [active, userId]
  );

  const markAllRead = useCallback(async () => {
    if (!active || !userId) return;
    await markAllStoreNotificationsRead(getOrCreateStore(userId));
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

/**
 * Resets module-level notification store state cleanly between isolated unit/component tests.
 */
export function resetRealtimeNotificationStoresForTests(): void {
  if (typeof document !== "undefined" && visibilityListenerAttached) {
    document.removeEventListener("visibilitychange", handleDocumentVisibilityChange);
    visibilityListenerAttached = false;
  }
  stores.clear();
  lastKnownVisible = getIsPageVisible();
}
