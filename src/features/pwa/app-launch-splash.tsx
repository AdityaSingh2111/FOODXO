// src/features/pwa/app-launch-splash.tsx
// Non-blocking sessionStorage-gated launch reveal featuring BrandLogo and a 350ms fade-out.
"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { BrandLogo } from "@/components/brand/brand-logo";
import { cn } from "@/lib/utils/cn";

export const LAUNCH_SPLASH_STORAGE_KEY = "marketplace_launch_splash_seen_v1";
const SPLASH_HOLD_MS = 180;
const SPLASH_FADE_MS = 350;

function subscribeHydrated(): () => void {
  return () => {};
}

function hasSeenLaunchSplash(): boolean {
  if (typeof window === "undefined") {
    return true;
  }
  try {
    return window.sessionStorage.getItem(LAUNCH_SPLASH_STORAGE_KEY) === "1";
  } catch {
    return true;
  }
}

function markLaunchSplashSeen(): void {
  try {
    window.sessionStorage.setItem(LAUNCH_SPLASH_STORAGE_KEY, "1");
  } catch {
    // Ignore storage quota or private-browsing restrictions cleanly.
  }
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function AppLaunchSplashOverlay() {
  const [shouldShow] = useState<boolean>(() => !hasSeenLaunchSplash());
  const [phase, setPhase] = useState<"visible" | "fading" | "done">(() =>
    shouldShow ? "visible" : "done"
  );

  useEffect(() => {
    if (!shouldShow) {
      return;
    }
    markLaunchSplashSeen();

    if (prefersReducedMotion()) {
      const quickTimer = window.setTimeout(() => setPhase("done"), 0);
      return () => window.clearTimeout(quickTimer);
    }

    const fadeTimer = window.setTimeout(() => {
      setPhase("fading");
    }, SPLASH_HOLD_MS);

    const doneTimer = window.setTimeout(() => {
      setPhase("done");
    }, SPLASH_HOLD_MS + SPLASH_FADE_MS);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [shouldShow]);

  if (phase === "done") {
    return null;
  }

  return (
    <div
      data-testid="app-launch-splash"
      data-state={phase}
      aria-hidden="true"
      className={cn(
        "bg-bg/95 pointer-events-none fixed inset-0 z-[var(--z-tooltip)] flex items-center justify-center transition-opacity duration-[350ms] ease-[var(--ease-standard)] motion-reduce:transition-none",
        phase === "fading" ? "opacity-0" : "opacity-100"
      )}
    >
      <div className="relative flex items-center justify-center px-6">
        <span
          aria-hidden="true"
          className="splash-pulse-ring border-primary/35 bg-primary-subtle/75 absolute -inset-5 rounded-full border-2"
        />
        <div className="border-primary/20 bg-surface-raised relative rounded-[var(--radius-2xl)] border px-6 py-4 shadow-md">
          <BrandLogo variant="full" size="lg" showTagline />
        </div>
      </div>
    </div>
  );
}

/**
 * Renders a non-blocking branded launch splash once per browser session or PWA startup,
 * staying completely unmounted during SSR so initial HTML and LCP remain unblocked.
 */
export function AppLaunchSplash() {
  const isHydrated = useSyncExternalStore(
    subscribeHydrated,
    () => true,
    () => false
  );

  if (!isHydrated) {
    return null;
  }

  return <AppLaunchSplashOverlay />;
}
