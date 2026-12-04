// src/features/notifications/realtime-notification-store.ts
// Ref-counted browser Realtime channel lifecycle manager with serialized remove/subscribe ordering.
"use client";

import {
  refreshNotificationStore,
  type NotificationUserStore,
} from "@/features/notifications/realtime-notification-api";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

import type { NotificationItemView } from "@/lib/domain/notifications.types";
import type { BrowserSupabaseClient } from "@/lib/supabase/browser";
import type { RealtimeChannel } from "@supabase/supabase-js";

const stores = new Map<string, NotificationUserStore>();
let visibilityListenerAttached = false;
let lastKnownVisible = true;

function getIsPageVisible(): boolean {
  if (typeof document === "undefined") return true;
  return document.visibilityState !== "hidden";
}

/** Returns true when at least one active consumer permits an open Realtime socket. */
export function hasActiveRealtimeConsumer(store: NotificationUserStore): boolean {
  if (store.consumers.size === 0) return false;
  const pageVisible = getIsPageVisible();
  for (const consumer of store.consumers.values()) {
    if (consumer.keepAliveInBackground || pageVisible) return true;
  }
  return false;
}

/** Returns or allocates the singleton ref-counted store for `userId`. */
export function getOrCreateNotificationStore(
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

async function safeRemoveChannel(
  supabase: BrowserSupabaseClient,
  channel: RealtimeChannel
): Promise<void> {
  try {
    await supabase.removeChannel(channel);
  } catch {
    // Best-effort teardown; never stall the serialized queue on socket disconnect errors.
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

/** Enqueues idempotent channel creation or teardown cleanly onto `store.channelOpQueue`. */
export function scheduleChannelReconcile(store: NotificationUserStore): void {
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

        if (store.channel) return;

        const supabase = createBrowserSupabaseClient();
        const stale = findTopicChannel(supabase, store.channelTopic);
        if (stale) {
          await safeRemoveChannel(supabase, stale);
        }
        if (!hasActiveRealtimeConsumer(store)) return;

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
              void refreshNotificationStore(store, { force: true });
            }
          )
          .subscribe();

        store.supabase = supabase;
        store.channel = channel;
      } catch {
        // Swallow transient WebSocket or env errors so queue stays settled.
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
      void refreshNotificationStore(store);
    }
  }
}

/** Attaches or cleans up the shared document visibility listener based on active consumers. */
export function syncNotificationVisibilityListener(): void {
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

/** Resets module-level notification store state cleanly between isolated unit/component tests. */
export function resetRealtimeNotificationStoresForTests(): void {
  if (typeof document !== "undefined" && visibilityListenerAttached) {
    document.removeEventListener("visibilitychange", handleDocumentVisibilityChange);
    visibilityListenerAttached = false;
  }
  stores.clear();
  lastKnownVisible = getIsPageVisible();
}
