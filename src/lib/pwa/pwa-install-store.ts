// src/lib/pwa/pwa-install-store.ts
// SSR-safe reactive PWA install store managing prompt capture, standalone detection, and cooldowns.
"use client";

import { useSyncExternalStore } from "react";

import {
  readIsPwaEngaged,
  readIsPwaStandalone,
  resetPwaEngagementMemory,
  startPwaEngagementTimer,
  trackPwaRouteVisit,
} from "@/lib/pwa/pwa-engagement";
import {
  PWA_DISMISS_COOLDOWN_MS,
  PWA_DISMISS_UNTIL_STORAGE_KEY,
  PWA_SERVER_SNAPSHOT,
  PWA_STORE_CHANGE_EVENT,
  detectPwaPlatform,
  readPwaStorageNumber,
  writePwaStorageItem,
} from "@/lib/pwa/pwa-platform";

import type {
  BeforeInstallPromptEvent,
  PwaInstallOutcome,
  PwaInstallState,
} from "@/lib/pwa/pwa-platform";

export {
  PWA_DISMISS_COOLDOWN_MS,
  PWA_DISMISS_UNTIL_STORAGE_KEY,
  PWA_ENGAGEMENT_DELAY_MS,
  PWA_ENGAGEMENT_MIN_VIEWS,
  PWA_SESSION_START_STORAGE_KEY,
  PWA_SESSION_VIEWS_STORAGE_KEY,
  detectPwaPlatform,
} from "@/lib/pwa/pwa-platform";
export type {
  BeforeInstallPromptEvent,
  PwaInstallOutcome,
  PwaInstallState,
  PwaPlatform,
} from "@/lib/pwa/pwa-platform";

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let isGuideOpen = false;
let isInstalled = false;
let isPrompting = false;
let memoryDismissedUntil = 0;
let cachedSnapshot: PwaInstallState = PWA_SERVER_SNAPSHOT;

function emitStoreChange(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(PWA_STORE_CHANGE_EVENT));
  }
}

/** Returns a referentially stable snapshot for React `useSyncExternalStore`. */
export function getPwaInstallSnapshot(): PwaInstallState {
  if (typeof window === "undefined") return PWA_SERVER_SNAPSHOT;
  const platform = detectPwaPlatform(
    window.navigator.userAgent ?? "",
    window.navigator.platform ?? "",
    window.navigator.maxTouchPoints ?? 0
  );
  const isStandalone = readIsPwaStandalone();
  const dismissedUntil = readPwaStorageNumber(
    "local",
    PWA_DISMISS_UNTIL_STORAGE_KEY,
    memoryDismissedUntil
  );
  const isDismissed = dismissedUntil > Date.now();
  const isEngaged = readIsPwaEngaged();
  const hasNativePrompt = deferredPrompt !== null;

  if (
    cachedSnapshot !== PWA_SERVER_SNAPSHOT &&
    cachedSnapshot.platform === platform &&
    cachedSnapshot.isStandalone === isStandalone &&
    cachedSnapshot.isDismissed === isDismissed &&
    cachedSnapshot.isEngaged === isEngaged &&
    cachedSnapshot.hasNativePrompt === hasNativePrompt &&
    cachedSnapshot.isGuideOpen === isGuideOpen &&
    cachedSnapshot.isInstalled === isInstalled &&
    cachedSnapshot.isPrompting === isPrompting
  ) {
    return cachedSnapshot;
  }

  cachedSnapshot = {
    platform,
    isStandalone,
    isDismissed,
    isEngaged,
    hasNativePrompt,
    isGuideOpen,
    isInstalled,
    isPrompting,
  };
  return cachedSnapshot;
}

function subscribePwaInstall(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === PWA_DISMISS_UNTIL_STORAGE_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener(PWA_STORE_CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", handleStorage);
  const media =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(display-mode: standalone)")
      : null;
  media?.addEventListener("change", onStoreChange);
  return () => {
    window.removeEventListener(PWA_STORE_CHANGE_EVENT, onStoreChange);
    window.removeEventListener("storage", handleStorage);
    media?.removeEventListener("change", onStoreChange);
  };
}

/** Subscribes a client component to PWA install state without SSR hydration mismatches. */
export function usePwaInstall(): PwaInstallState {
  return useSyncExternalStore(
    subscribePwaInstall,
    getPwaInstallSnapshot,
    () => PWA_SERVER_SNAPSHOT
  );
}

/** Opens the device-specific PWA installation guide sheet from anywhere in the app. */
export function openInstallGuide(): void {
  isGuideOpen = true;
  emitStoreChange();
}

/** Closes the device-specific PWA installation guide sheet. */
export function closeInstallGuide(): void {
  isGuideOpen = false;
  emitStoreChange();
}

/** Dismisses the floating install banner for 7 days via brand-scoped localStorage persistence. */
export function dismissInstallBanner(): void {
  const dismissedUntil = Date.now() + PWA_DISMISS_COOLDOWN_MS;
  memoryDismissedUntil = dismissedUntil;
  writePwaStorageItem("local", PWA_DISMISS_UNTIL_STORAGE_KEY, String(dismissedUntil));
  emitStoreChange();
}

/** Triggers the captured Chromium `beforeinstallprompt` dialog when available. */
export async function triggerNativeInstall(): Promise<PwaInstallOutcome> {
  if (!deferredPrompt) return "unavailable";
  const promptEvent = deferredPrompt;
  isPrompting = true;
  emitStoreChange();
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    deferredPrompt = null;
    if (choice.outcome === "accepted") {
      isInstalled = true;
      isGuideOpen = false;
      return "accepted";
    }
    return "dismissed";
  } catch {
    deferredPrompt = null;
    return "unavailable";
  } finally {
    isPrompting = false;
    emitStoreChange();
  }
}

/** Records a route visit in sessionStorage so the auto-banner gates behind >= 2 visits or >= 25s. */
export function recordPwaPageView(pathname: string): void {
  if (trackPwaRouteVisit(pathname)) {
    emitStoreChange();
  }
}

/** Attaches global `beforeinstallprompt`, `appinstalled`, and 25s engagement listeners once on mount. */
export function attachPwaInstallListeners(onAppInstalled?: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const stopTimer = startPwaEngagementTimer(emitStoreChange);

  const handleBeforeInstallPrompt = (event: Event) => {
    event.preventDefault();
    // Browser beforeinstallprompt extends Event with prompt() and userChoice.
    deferredPrompt = event as BeforeInstallPromptEvent;
    isInstalled = false;
    emitStoreChange();
  };

  const handleAppInstalled = () => {
    deferredPrompt = null;
    isInstalled = true;
    isGuideOpen = false;
    emitStoreChange();
    onAppInstalled?.();
  };

  window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
  window.addEventListener("appinstalled", handleAppInstalled);
  return () => {
    stopTimer();
    window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.removeEventListener("appinstalled", handleAppInstalled);
  };
}

/** Resets module-level PWA store state for deterministic unit and component test isolation. */
export function resetPwaInstallStoreForTests(): void {
  deferredPrompt = null;
  isGuideOpen = false;
  isInstalled = false;
  isPrompting = false;
  memoryDismissedUntil = 0;
  cachedSnapshot = PWA_SERVER_SNAPSHOT;
  resetPwaEngagementMemory();
  emitStoreChange();
}
