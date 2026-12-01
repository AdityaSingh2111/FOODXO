// src/lib/utils/viewport.ts
// Hydration-safe viewport breakpoint hooks backed by useSyncExternalStore.
"use client";

import { useSyncExternalStore } from "react";

const BELOW_SM_MEDIA_QUERY = "(max-width: 639px)";
const BELOW_MD_MEDIA_QUERY = "(max-width: 767px)";
const BELOW_LG_MEDIA_QUERY = "(max-width: 1023px)";
const REDUCED_MOTION_MEDIA_QUERY = "(prefers-reduced-motion: reduce)";

function createMediaQuerySubscriber(query: string): (callback: () => void) => () => void {
  return (callback: () => void) => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return () => {};
    }
    const mediaQuery = window.matchMedia(query);
    mediaQuery.addEventListener("change", callback);
    return () => mediaQuery.removeEventListener("change", callback);
  };
}

function getMediaQuerySnapshot(query: string): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(query).matches;
}

const subscribeBelowSm = createMediaQuerySubscriber(BELOW_SM_MEDIA_QUERY);
const subscribeBelowMd = createMediaQuerySubscriber(BELOW_MD_MEDIA_QUERY);
const subscribeBelowLg = createMediaQuerySubscriber(BELOW_LG_MEDIA_QUERY);
const subscribeReducedMotion = createMediaQuerySubscriber(REDUCED_MOTION_MEDIA_QUERY);

/**
 * Tracks `< 640px` (`< sm`) viewport breakpoints cleanly without SSR hydration mismatches.
 */
export function useIsBelowSmViewport(): boolean {
  return useSyncExternalStore(
    subscribeBelowSm,
    () => getMediaQuerySnapshot(BELOW_SM_MEDIA_QUERY),
    () => false
  );
}

/**
 * Tracks `< 768px` (`< md`) viewport breakpoints cleanly without SSR hydration mismatches.
 */
export function useIsBelowMdViewport(): boolean {
  return useSyncExternalStore(
    subscribeBelowMd,
    () => getMediaQuerySnapshot(BELOW_MD_MEDIA_QUERY),
    () => false
  );
}

/**
 * Tracks `< 1024px` (`< lg`) viewport breakpoints cleanly without SSR hydration mismatches.
 */
export function useIsBelowLgViewport(): boolean {
  return useSyncExternalStore(
    subscribeBelowLg,
    () => getMediaQuerySnapshot(BELOW_LG_MEDIA_QUERY),
    () => false
  );
}

/**
 * Tracks `(prefers-reduced-motion: reduce)` cleanly without SSR hydration mismatches.
 */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => getMediaQuerySnapshot(REDUCED_MOTION_MEDIA_QUERY),
    () => false
  );
}
