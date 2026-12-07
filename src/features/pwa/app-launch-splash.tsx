// src/features/pwa/app-launch-splash.tsx
// Zero-DOM lifecycle orchestrator for the pure-CSS Frame-0 PWA splash curtain.
// Toggles data-pwa-splash="fading" for a 220ms transition once hydrated, then removes attributes.
"use client";

import { useEffect } from "react";

import {
  PWA_BOOT_SPLASH_ATTR,
  PWA_BOOT_SPLASH_START_ATTR,
  PWA_LAUNCH_SPLASH_STORAGE_KEY,
  writePwaStorageItem,
} from "@/lib/pwa/pwa-platform";

export const LAUNCH_SPLASH_STORAGE_KEY = PWA_LAUNCH_SPLASH_STORAGE_KEY;
export const SPLASH_HOLD_MS = 180;
export const SPLASH_FADE_MS = 220;
export const SPLASH_HARD_CAP_MS = 1100;

function clearSplashAttributes(): void {
  if (typeof document === "undefined") return;
  document.documentElement.removeAttribute(PWA_BOOT_SPLASH_ATTR);
  document.documentElement.removeAttribute(PWA_BOOT_SPLASH_START_ATTR);
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function readBootElapsedMs(): number {
  if (typeof document === "undefined") return 0;
  const rawStart = document.documentElement.getAttribute(PWA_BOOT_SPLASH_START_ATTR);
  if (!rawStart) return 0;
  const parsed = Number(rawStart);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.max(0, Date.now() - parsed);
}

/**
 * Coordinates clean dismissal of the Frame-0 pure-CSS `html[data-pwa-splash="booting"]` curtain
 * after React hydration, rendering zero DOM elements so regular web visits pay 0ms overhead.
 */
export function AppLaunchSplash(): null {
  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }

    const currentState = document.documentElement.getAttribute(PWA_BOOT_SPLASH_ATTR);
    if (currentState !== "booting") {
      return;
    }

    const reducedMotion = prefersReducedMotion();
    const bootElapsedMs = readBootElapsedMs();
    const remainingHoldMs = reducedMotion ? 0 : Math.max(0, SPLASH_HOLD_MS - bootElapsedMs);
    const remainingHardCapMs = Math.max(SPLASH_FADE_MS, SPLASH_HARD_CAP_MS - bootElapsedMs);

    let rafId: number | null = null;
    let holdTimer: number | null = null;
    let doneTimer: number | null = null;
    const hardCapTimer = window.setTimeout(() => {
      writePwaStorageItem("session", LAUNCH_SPLASH_STORAGE_KEY, "1");
      clearSplashAttributes();
    }, remainingHardCapMs);

    const startFadeOut = () => {
      const triggerFade = () => {
        writePwaStorageItem("session", LAUNCH_SPLASH_STORAGE_KEY, "1");
        document.documentElement.setAttribute(PWA_BOOT_SPLASH_ATTR, "fading");
        doneTimer = window.setTimeout(() => {
          clearSplashAttributes();
        }, SPLASH_FADE_MS);
      };

      if (remainingHoldMs === 0) {
        triggerFade();
      } else {
        holdTimer = window.setTimeout(triggerFade, remainingHoldMs);
      }
    };

    if (typeof window.requestAnimationFrame === "function") {
      rafId = window.requestAnimationFrame(startFadeOut);
    } else {
      holdTimer = window.setTimeout(startFadeOut, 16);
    }

    return () => {
      window.clearTimeout(hardCapTimer);
      if (rafId !== null && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(rafId);
      }
      if (holdTimer !== null) {
        window.clearTimeout(holdTimer);
      }
      if (doneTimer !== null) {
        window.clearTimeout(doneTimer);
      }
    };
  }, []);

  return null;
}
