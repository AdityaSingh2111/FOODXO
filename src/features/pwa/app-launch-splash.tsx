// src/features/pwa/app-launch-splash.tsx
// Frame-0 SSR Bold Terracotta launch reveal with poised morph-out, standalone awareness,
// reduced-motion support, and pure-CSS failsafe dismissal.
"use client";

import { useEffect, useState } from "react";

import { brandConfig } from "@/config/brand";
import { readIsPwaStandalone } from "@/lib/pwa/pwa-engagement";
import { cn } from "@/lib/utils/cn";

export const LAUNCH_SPLASH_STORAGE_KEY = "marketplace_launch_splash_seen_v1";
export const SPLASH_HOLD_MS = 420;
export const SPLASH_MORPH_MS = 420;
export const SPLASH_FAST_EXIT_MS = 180;
export const SPLASH_HARD_CAP_MS = 1100;

const SPLASH_REDUCED_HOLD_MS = 100;

function hasSeenLaunchSplash(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.sessionStorage.getItem(LAUNCH_SPLASH_STORAGE_KEY) === "1";
  } catch {
    return false;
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

function SplashEmblemMark({ className }: { readonly className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="25" y="16" width="3.5" height="10" rx="1.75" fill="currentColor" />
      <rect x="30.25" y="13" width="3.5" height="12" rx="1.75" fill="currentColor" />
      <rect x="35.5" y="16" width="3.5" height="10" rx="1.75" fill="currentColor" />
      <rect x="14" y="30" width="36" height="4" rx="2" fill="currentColor" />
      <path d="M18 34h28c0 9.941-6.268 15-14 15s-14-5.059-14-15Z" fill="currentColor" />
      <rect x="24" y="50" width="16" height="3.5" rx="1.75" fill="currentColor" />
    </svg>
  );
}

/**
 * Renders the Frame-0 SSR Bold Terracotta splash overlay across cold loads and standalone PWA
 * launches, morphing out smoothly after hydration without blocking interactions or soft navigation.
 */
export function AppLaunchSplash() {
  const [phase, setPhase] = useState<"visible" | "fading" | "done">("visible");
  const [exitMode, setExitMode] = useState<"poised" | "fast">("poised");

  useEffect(() => {
    const alreadyShown = hasSeenLaunchSplash();
    const isStandalone = readIsPwaStandalone();
    const reducedMotion = prefersReducedMotion();

    let rafId: number | null = null;
    let holdTimer: number | null = null;
    let doneTimer: number | null = null;
    const hardCapTimer = window.setTimeout(() => {
      setPhase("done");
    }, SPLASH_HARD_CAP_MS);

    if (!isStandalone && alreadyShown) {
      // Schedule via macrotask so initial hydration matches SSR Frame-0 markup identically.
      holdTimer = window.setTimeout(() => {
        setExitMode("fast");
        setPhase("fading");
        doneTimer = window.setTimeout(() => {
          setPhase("done");
        }, SPLASH_FAST_EXIT_MS);
      }, 0);
    } else {
      markLaunchSplashSeen();

      const startExitSequence = () => {
        const holdMs = reducedMotion ? SPLASH_REDUCED_HOLD_MS : SPLASH_HOLD_MS;
        const exitMs = reducedMotion ? SPLASH_FAST_EXIT_MS : SPLASH_MORPH_MS;
        if (reducedMotion) {
          setExitMode("fast");
        }
        holdTimer = window.setTimeout(() => {
          setPhase("fading");
          doneTimer = window.setTimeout(() => {
            setPhase("done");
          }, exitMs);
        }, holdMs);
      };

      if (typeof window.requestAnimationFrame === "function") {
        rafId = window.requestAnimationFrame(startExitSequence);
      } else {
        holdTimer = window.setTimeout(startExitSequence, 16);
      }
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

  if (phase === "done") {
    return null;
  }

  return (
    <div
      data-testid="app-launch-splash"
      data-state={phase}
      data-exit-mode={exitMode}
      aria-hidden="true"
      style={{
        backgroundColor: brandConfig.theme.themeColor,
        backgroundImage:
          "radial-gradient(circle at 50% 42%, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0) 64%)",
      }}
      className={cn(
        "bg-primary splash-failsafe pointer-events-none fixed inset-0 z-[var(--z-tooltip)] flex flex-col items-center justify-between px-6 text-white will-change-[opacity,transform] select-none",
        exitMode === "fast"
          ? "transition-opacity duration-[180ms] ease-out motion-reduce:duration-100"
          : "transition-[opacity,transform] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-opacity motion-reduce:duration-150",
        phase === "fading"
          ? exitMode === "fast"
            ? "opacity-0"
            : "scale-[1.05] opacity-0 motion-reduce:scale-100"
          : "scale-100 opacity-100"
      )}
    >
      <div aria-hidden="true" className="h-8" />

      <div className="splash-emblem-settle flex flex-1 flex-col items-center justify-center gap-5">
        <div className="relative flex size-24 items-center justify-center sm:size-28">
          <span
            aria-hidden="true"
            className="splash-pulse-ring absolute -inset-3 rounded-full border-2 border-white/30 bg-white/10"
          />
          <span
            aria-hidden="true"
            className="relative flex size-24 items-center justify-center rounded-full border border-white/25 bg-white/12 shadow-sm sm:size-28"
          >
            <SplashEmblemMark className="size-14 text-white sm:size-16" />
          </span>
        </div>

        <span className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
          {brandConfig.name}
        </span>
      </div>

      <div className="pb-[max(2rem,env(safe-area-inset-bottom))]">
        <p className="text-center text-xs font-semibold tracking-[0.2em] text-white/80 uppercase">
          {brandConfig.tagline}
        </p>
      </div>
    </div>
  );
}
