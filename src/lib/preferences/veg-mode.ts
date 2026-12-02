// src/lib/preferences/veg-mode.ts
// Client-only Pure Veg Mode store synchronizing boolean preference across localStorage, cookie, and React.
"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

import {
  VEG_MODE_COOKIE_NAME,
  parseVegModeCookie,
  serializeVegModeCookie,
} from "@/lib/preferences/veg-mode-cookie";

export { VEG_MODE_COOKIE_NAME, parseVegModeCookie, serializeVegModeCookie };

const VEG_MODE_CHANGE_EVENT = `${VEG_MODE_COOKIE_NAME}:change`;
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

function readRawCookieValue(): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  const prefix = `${VEG_MODE_COOKIE_NAME}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return trimmed.slice(prefix.length);
    }
  }
  return null;
}

/** Returns the current persisted Pure Veg Mode boolean on the client. */
export function getVegModeSnapshot(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    const stored = window.localStorage.getItem(VEG_MODE_COOKIE_NAME);
    if (stored !== null) {
      return parseVegModeCookie(stored);
    }
  } catch {
    // Ignore storage access restrictions in private browsing modes.
  }
  return parseVegModeCookie(readRawCookieValue());
}

function subscribeToVegMode(callback: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === VEG_MODE_COOKIE_NAME) {
      callback();
    }
  };
  window.addEventListener(VEG_MODE_CHANGE_EVENT, callback);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(VEG_MODE_CHANGE_EVENT, callback);
    window.removeEventListener("storage", handleStorage);
  };
}

/** Persists Pure Veg Mode (`"1"` / `"0"`) in `localStorage` and cookie (`SameSite=Lax`) and notifies subscribers. */
export function setVegMode(enabled: boolean): void {
  if (typeof window === "undefined") {
    return;
  }
  const serialized = serializeVegModeCookie(enabled);
  try {
    window.localStorage.setItem(VEG_MODE_COOKIE_NAME, serialized);
  } catch {
    // Ignore storage quota errors cleanly.
  }

  if (typeof document !== "undefined") {
    const secureFlag = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${VEG_MODE_COOKIE_NAME}=${serialized}; path=/; max-age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secureFlag}`;
  }

  window.dispatchEvent(new Event(VEG_MODE_CHANGE_EVENT));
}

/** Flips the persisted Pure Veg Mode state and returns the updated boolean. */
export function toggleVegMode(): boolean {
  const next = !getVegModeSnapshot();
  setVegMode(next);
  return next;
}

/** React hook subscribing to Pure Veg Mode without SSR hydration mismatches. */
export function useVegMode(initialValue = false): boolean {
  return useSyncExternalStore(subscribeToVegMode, getVegModeSnapshot, () => initialValue);
}

/** Syncs URL `?veg=1` deep links and browser Back/Forward transitions into Pure Veg Mode store. */
export function useSyncUrlVegMode(urlVeg: boolean): void {
  const prevUrlVegRef = useRef(urlVeg);
  const initializedRef = useRef(false);

  useEffect(() => {
    const prevUrlVeg = prevUrlVegRef.current;
    prevUrlVegRef.current = urlVeg;
    if (!initializedRef.current) {
      initializedRef.current = true;
      if (urlVeg) setVegMode(true);
      return;
    }
    if (urlVeg !== prevUrlVeg) {
      setVegMode(urlVeg);
    }
  }, [urlVeg]);
}
