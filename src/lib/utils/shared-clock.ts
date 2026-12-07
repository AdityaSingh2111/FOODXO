// src/lib/utils/shared-clock.ts
// Shared visibility-aware wall-clock store via useSyncExternalStore replacing per-card setIntervals.
"use client";

import { useCallback, useSyncExternalStore } from "react";

interface SharedClockBucket {
  readonly intervalMs: number;
  nowMs: number;
  timerId: number | null;
  readonly listeners: Set<() => void>;
}

const clockBuckets = new Map<number, SharedClockBucket>();
let visibilityAttached = false;
let fallbackSnapMs = 0;

function isDocumentVisible(): boolean {
  return typeof document === "undefined" || document.visibilityState !== "hidden";
}

function readCoalescedFallbackNow(intervalMs: number): number {
  const now = Date.now();
  if (fallbackSnapMs === 0 || now - fallbackSnapMs >= intervalMs) {
    fallbackSnapMs = now;
  }
  return fallbackSnapMs;
}

function notifyBucket(bucket: SharedClockBucket): void {
  bucket.nowMs = Date.now();
  fallbackSnapMs = bucket.nowMs;
  for (const listener of bucket.listeners) {
    listener();
  }
}

function syncBucketTimer(bucket: SharedClockBucket): void {
  const shouldRun =
    typeof window !== "undefined" && bucket.listeners.size > 0 && isDocumentVisible();

  if (shouldRun && bucket.timerId === null) {
    bucket.nowMs = Date.now();
    fallbackSnapMs = bucket.nowMs;
    bucket.timerId = window.setInterval(() => {
      notifyBucket(bucket);
    }, bucket.intervalMs);
  } else if (!shouldRun && bucket.timerId !== null) {
    window.clearInterval(bucket.timerId);
    bucket.timerId = null;
  }
}

function handleVisibilityChange(): void {
  const visible = isDocumentVisible();
  for (const bucket of clockBuckets.values()) {
    if (visible && bucket.listeners.size > 0) {
      notifyBucket(bucket);
    }
    syncBucketTimer(bucket);
  }
}

function syncGlobalVisibilityListener(): void {
  if (typeof document === "undefined") {
    return;
  }
  let hasAnyListeners = false;
  for (const bucket of clockBuckets.values()) {
    if (bucket.listeners.size > 0) {
      hasAnyListeners = true;
      break;
    }
  }

  if (hasAnyListeners && !visibilityAttached) {
    document.addEventListener("visibilitychange", handleVisibilityChange);
    visibilityAttached = true;
  } else if (!hasAnyListeners && visibilityAttached) {
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    visibilityAttached = false;
  }
}

function getOrCreateBucket(intervalMs: number): SharedClockBucket {
  let bucket = clockBuckets.get(intervalMs);
  if (!bucket) {
    bucket = {
      intervalMs,
      nowMs: Date.now(),
      timerId: null,
      listeners: new Set(),
    };
    clockBuckets.set(intervalMs, bucket);
  }
  return bucket;
}

const NOOP_UNSUBSCRIBE = () => {};
const getServerSnapshot = (): number | null => null;

/**
 * Subscribes to a single shared interval ticker (paused when tab is hidden) so dozens of
 * countdown badges share one timer instead of mounting N independent `setInterval` loops.
 * Returns `null` during SSR/hydration to prevent wall-clock hydration mismatches.
 */
export function useSharedClockMs(intervalMs = 30_000, enabled = true): number | null {
  const subscribe = useCallback(
    (onStoreChange: () => void): (() => void) => {
      if (!enabled || typeof window === "undefined") {
        return NOOP_UNSUBSCRIBE;
      }
      const bucket = getOrCreateBucket(intervalMs);
      const wasEmpty = bucket.listeners.size === 0;
      bucket.listeners.add(onStoreChange);
      if (wasEmpty) {
        bucket.nowMs = Date.now();
        fallbackSnapMs = bucket.nowMs;
      }
      syncBucketTimer(bucket);
      syncGlobalVisibilityListener();

      return () => {
        bucket.listeners.delete(onStoreChange);
        syncBucketTimer(bucket);
        if (bucket.listeners.size === 0) {
          clockBuckets.delete(intervalMs);
        }
        syncGlobalVisibilityListener();
      };
    },
    [enabled, intervalMs]
  );

  const getSnapshot = useCallback((): number | null => {
    if (!enabled || typeof window === "undefined") {
      return null;
    }
    const existing = clockBuckets.get(intervalMs);
    return existing ? existing.nowMs : readCoalescedFallbackNow(intervalMs);
  }, [enabled, intervalMs]);

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
