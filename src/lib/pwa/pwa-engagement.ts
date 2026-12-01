// src/lib/pwa/pwa-engagement.ts
// Client-only standalone detection and sessionStorage engagement tracking (>= 2 views or >= 25s).
"use client";

import {
  PWA_ENGAGEMENT_DELAY_MS,
  PWA_ENGAGEMENT_MIN_VIEWS,
  PWA_SESSION_LAST_PATH_STORAGE_KEY,
  PWA_SESSION_START_STORAGE_KEY,
  PWA_SESSION_VIEWS_STORAGE_KEY,
  readPwaStorageNumber,
  writePwaStorageItem,
} from "@/lib/pwa/pwa-platform";

interface NavigatorWithStandalone extends Navigator {
  readonly standalone?: boolean;
}

let engagedByTimer = false;
let memoryPageViews = 0;
let memorySessionStart = 0;
let memoryLastPath: string | null = null;

/** Checks whether the app is currently running inside an installed standalone PWA window. */
export function readIsPwaStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const mediaMatch =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;
  // Safari exposes non-standard navigator.standalone boolean on iOS home-screen launches.
  const navStandalone = (window.navigator as NavigatorWithStandalone).standalone === true;
  return mediaMatch || navStandalone;
}

/** Returns true once the visitor has viewed >= 2 routes or stayed >= 25s in the active session. */
export function readIsPwaEngaged(): boolean {
  if (engagedByTimer) return true;
  const views = readPwaStorageNumber("session", PWA_SESSION_VIEWS_STORAGE_KEY, memoryPageViews);
  if (views >= PWA_ENGAGEMENT_MIN_VIEWS) return true;
  const startedAt = readPwaStorageNumber(
    "session",
    PWA_SESSION_START_STORAGE_KEY,
    memorySessionStart
  );
  return startedAt > 0 && Date.now() - startedAt >= PWA_ENGAGEMENT_DELAY_MS;
}

/** Records a route visit and returns true when view count changes. */
export function trackPwaRouteVisit(pathname: string): boolean {
  if (typeof window === "undefined") return false;
  const startedAt = readPwaStorageNumber(
    "session",
    PWA_SESSION_START_STORAGE_KEY,
    memorySessionStart
  );
  if (startedAt === 0) {
    engagedByTimer = false;
    const now = Date.now();
    memorySessionStart = now;
    writePwaStorageItem("session", PWA_SESSION_START_STORAGE_KEY, String(now));
  }
  let lastPath = memoryLastPath;
  try {
    lastPath = window.sessionStorage.getItem(PWA_SESSION_LAST_PATH_STORAGE_KEY) ?? memoryLastPath;
  } catch {
    // Keep memoryLastPath fallback.
  }
  const currentViews = readPwaStorageNumber(
    "session",
    PWA_SESSION_VIEWS_STORAGE_KEY,
    memoryPageViews
  );
  if (currentViews === 0 || lastPath !== pathname) {
    const nextViews = currentViews + 1;
    memoryPageViews = nextViews;
    memoryLastPath = pathname;
    writePwaStorageItem("session", PWA_SESSION_VIEWS_STORAGE_KEY, String(nextViews));
    writePwaStorageItem("session", PWA_SESSION_LAST_PATH_STORAGE_KEY, pathname);
    return true;
  }
  return false;
}

/** Starts the 25-second engagement countdown timer and returns its cleanup callback. */
export function startPwaEngagementTimer(onEngaged: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  let startedAt = readPwaStorageNumber(
    "session",
    PWA_SESSION_START_STORAGE_KEY,
    memorySessionStart
  );
  if (startedAt === 0) {
    engagedByTimer = false;
    startedAt = Date.now();
    memorySessionStart = startedAt;
    writePwaStorageItem("session", PWA_SESSION_START_STORAGE_KEY, String(startedAt));
  }
  const remainingMs = Math.max(0, PWA_ENGAGEMENT_DELAY_MS - (Date.now() - startedAt));
  const timerId = window.setTimeout(() => {
    engagedByTimer = true;
    onEngaged();
  }, remainingMs);
  return () => window.clearTimeout(timerId);
}

/** Resets in-memory engagement state for deterministic unit and component test runs. */
export function resetPwaEngagementMemory(): void {
  engagedByTimer = false;
  memoryPageViews = 0;
  memorySessionStart = 0;
  memoryLastPath = null;
}
