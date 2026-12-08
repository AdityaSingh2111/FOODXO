// src/lib/ui/use-floating-nav-scroll.ts
// Shared rAF-throttled passive scroll-compaction hook updating data-compact directly with zero re-renders.
"use client";

import { useEffect } from "react";

import type { RefObject } from "react";

const COMPACT_MIN_SCROLL_Y = 56;
const DOWNWARD_COMPACT_DELTA_PX = 14;
const UPWARD_EXPAND_DELTA_PX = 18;
const MOBILE_VIEWPORT_MEDIA_QUERY = "(max-width: 1023px)";

function readClampedScrollY(): number {
  if (typeof window === "undefined") {
    return 0;
  }
  const rawY = Math.max(0, window.scrollY || 0);
  if (rawY < COMPACT_MIN_SCROLL_Y) {
    return rawY;
  }
  const docEl = document.documentElement;
  // Clamp against maxScrollY so mobile bottom rubber-band rebound never triggers upward expansion.
  if (!docEl || docEl.scrollHeight <= 0 || window.innerHeight <= 0) {
    return rawY;
  }
  const maxScrollY = Math.max(0, docEl.scrollHeight - window.innerHeight);
  return Math.min(rawY, maxScrollY);
}

export interface UseFloatingNavScrollOptions {
  /** Only attaches mobile viewport scroll listeners when the bottom nav is mounted and active. */
  readonly enabled: boolean;
  /** Route or active-item key that resets compact state back to expanded on navigation. */
  readonly resetKey: string;
}

/**
 * Coordinates adaptive expanded/compact scroll state on a floating mobile `<nav>` element via
 * direct `data-compact` DOM attribute updates inside a single `requestAnimationFrame`-throttled
 * passive scroll listener (zero React re-renders during scroll).
 */
export function useFloatingNavScroll(
  navRef: RefObject<HTMLElement | null>,
  { enabled, resetKey }: UseFloatingNavScrollOptions
): void {
  useEffect(() => {
    const navEl = navRef.current;
    if (!enabled || !navEl || typeof window === "undefined") {
      return;
    }

    let isCompact = false;
    let prevScrollY = readClampedScrollY();
    let downAnchorY = prevScrollY;
    let upAnchorY = prevScrollY;
    let rafId: number | null = null;
    let attached = false;

    const applyCompactState = (nextCompact: boolean) => {
      if (isCompact === nextCompact) {
        return;
      }
      isCompact = nextCompact;
      navEl.dataset.compact = nextCompact ? "true" : "false";
    };

    const resetScrollState = () => {
      const initialY = readClampedScrollY();
      prevScrollY = initialY;
      downAnchorY = initialY;
      upAnchorY = initialY;
      isCompact = false;
      navEl.dataset.compact = "false";
    };

    const flushScrollFrame = () => {
      rafId = null;
      const currentY = readClampedScrollY();

      if (currentY < COMPACT_MIN_SCROLL_Y) {
        prevScrollY = currentY;
        downAnchorY = currentY;
        upAnchorY = currentY;
        applyCompactState(false);
        return;
      }

      if (currentY < prevScrollY) {
        prevScrollY = currentY;
        downAnchorY = currentY;
        if (isCompact && upAnchorY - currentY >= UPWARD_EXPAND_DELTA_PX) {
          applyCompactState(false);
        }
        return;
      }

      if (currentY > prevScrollY) {
        prevScrollY = currentY;
        upAnchorY = currentY;
        if (!isCompact && currentY - downAnchorY >= DOWNWARD_COMPACT_DELTA_PX) {
          applyCompactState(true);
        }
      }
    };

    const handleScroll = () => {
      if (rafId !== null) {
        return;
      }
      rafId = window.requestAnimationFrame(flushScrollFrame);
    };

    const handleRouteRestore = () => {
      resetScrollState();
    };

    const attachListeners = () => {
      if (attached) return;
      attached = true;
      resetScrollState();
      window.addEventListener("scroll", handleScroll, { passive: true });
      window.addEventListener("popstate", handleRouteRestore);
      window.addEventListener("pageshow", handleRouteRestore);
    };

    const detachListeners = () => {
      if (!attached) return;
      attached = false;
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("popstate", handleRouteRestore);
      window.removeEventListener("pageshow", handleRouteRestore);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      applyCompactState(false);
    };

    const hasMatchMedia = typeof window.matchMedia === "function";
    const mobileMediaQuery = hasMatchMedia ? window.matchMedia(MOBILE_VIEWPORT_MEDIA_QUERY) : null;

    if (!mobileMediaQuery || mobileMediaQuery.matches) {
      attachListeners();
    } else {
      resetScrollState();
    }

    const handleViewportChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        attachListeners();
      } else {
        detachListeners();
      }
    };

    mobileMediaQuery?.addEventListener("change", handleViewportChange);

    return () => {
      mobileMediaQuery?.removeEventListener("change", handleViewportChange);
      detachListeners();
    };
  }, [enabled, navRef, resetKey]);
}
