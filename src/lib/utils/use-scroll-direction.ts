// src/lib/utils/use-scroll-direction.ts
// Shared passive scroll-direction store with bidirectional hysteresis and overscroll clamping.
"use client";

import { useSyncExternalStore } from "react";

const HEADER_COLLAPSE_MIN_Y = 64;
const DOWNWARD_COLLAPSE_DELTA_PX = 12;
const UPWARD_EXPAND_DELTA_PX = 16;

export interface ScrollDirectionState {
  /** `true` when scrolled past 64px downward by >= 12px; `false` near top or after >= 16px upward scroll. */
  readonly isHeaderCollapsed: boolean;
}

const listeners = new Set<() => void>();
let collapsedSnapshot = false;
let prevScrollY = 0;
let downAnchorY = 0;
let upAnchorY = 0;
let detachWindowListener: (() => void) | null = null;

function readClampedScrollY(): number {
  if (typeof window === "undefined") {
    return 0;
  }
  const rawY = Math.max(0, window.scrollY);
  // Skip layout-metric reads near top of page where overscroll clamping cannot apply.
  if (rawY < HEADER_COLLAPSE_MIN_Y) {
    return rawY;
  }
  const docEl = document.documentElement;
  // Clamp against maxScrollY in real layouts so mobile bottom rubber-band rebounds do not look like upward scrolls,
  // while leaving mocked window.scrollY intact in jsdom environments where scrollHeight is 0.
  if (!docEl || docEl.scrollHeight <= 0 || window.innerHeight <= 0) {
    return rawY;
  }
  const maxScrollY = Math.max(0, docEl.scrollHeight - window.innerHeight);
  return Math.min(rawY, maxScrollY);
}

function setCollapsedState(next: boolean): void {
  if (collapsedSnapshot === next) {
    return;
  }
  collapsedSnapshot = next;
  for (const listener of listeners) {
    listener();
  }
}

function handleWindowScroll(): void {
  const currentY = readClampedScrollY();

  if (currentY < HEADER_COLLAPSE_MIN_Y) {
    prevScrollY = currentY;
    downAnchorY = currentY;
    upAnchorY = currentY;
    setCollapsedState(false);
    return;
  }

  if (currentY < prevScrollY) {
    // Reset the downward anchor immediately, but require deliberate upward travel before expanding
    // so touch lift micro-jitter and minor scroll adjustments do not bounce the header.
    prevScrollY = currentY;
    downAnchorY = currentY;
    if (collapsedSnapshot && upAnchorY - currentY >= UPWARD_EXPAND_DELTA_PX) {
      setCollapsedState(false);
    }
    return;
  }

  if (currentY > prevScrollY) {
    // Track the deepest downward point as the upward-expansion anchor so small upward jitter stays collapsed.
    prevScrollY = currentY;
    upAnchorY = currentY;
    if (!collapsedSnapshot && currentY - downAnchorY >= DOWNWARD_COLLAPSE_DELTA_PX) {
      setCollapsedState(true);
    }
  }
}

function subscribeScrollDirection(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);
  if (!detachWindowListener && typeof window !== "undefined") {
    prevScrollY = readClampedScrollY();
    downAnchorY = prevScrollY;
    upAnchorY = prevScrollY;
    collapsedSnapshot = false;
    window.addEventListener("scroll", handleWindowScroll, { passive: true });
    detachWindowListener = () => {
      window.removeEventListener("scroll", handleWindowScroll);
      detachWindowListener = null;
      collapsedSnapshot = false;
      prevScrollY = 0;
      downAnchorY = 0;
      upAnchorY = 0;
    };
  }

  return () => {
    listeners.delete(onStoreChange);
    if (listeners.size === 0) {
      detachWindowListener?.();
    }
  };
}

function getScrollDirectionSnapshot(): boolean {
  return collapsedSnapshot;
}

function getScrollDirectionServerSnapshot(): boolean {
  return false;
}

/**
 * Subscribes to a shared passive `scroll` store with a 64px top threshold, 12px downward
 * collapse hysteresis, 16px upward expand hysteresis, and bottom-overscroll clamping.
 */
export function useScrollDirection(): ScrollDirectionState {
  const isHeaderCollapsed = useSyncExternalStore(
    subscribeScrollDirection,
    getScrollDirectionSnapshot,
    getScrollDirectionServerSnapshot
  );

  return { isHeaderCollapsed };
}
