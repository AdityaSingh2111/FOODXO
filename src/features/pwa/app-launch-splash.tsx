// src/features/pwa/app-launch-splash.tsx
// Frame-0 PWA terracotta launch reveal with seamless static-to-animated handoff,
// session-once deduplication, reduced-motion support, and pure-CSS failsafe dismissal.
"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import { brandConfig } from "@/config/brand";
import { readIsPwaStandalone, subscribePwaDisplayMode } from "@/lib/pwa/pwa-engagement";
import {
  PWA_BOOT_SKIP_PATH_PREFIXES,
  PWA_BOOT_SPLASH_ATTR,
  PWA_BOOT_SPLASH_START_ATTR,
  PWA_LAUNCH_SPLASH_STORAGE_KEY,
  writePwaStorageItem,
} from "@/lib/pwa/pwa-platform";
import { cn } from "@/lib/utils/cn";

export const LAUNCH_SPLASH_STORAGE_KEY = PWA_LAUNCH_SPLASH_STORAGE_KEY;
export const SPLASH_HOLD_MS = 420;
export const SPLASH_MORPH_MS = 420;
export const SPLASH_FAST_EXIT_MS = 180;
export const SPLASH_HARD_CAP_MS = 1100;

const SPLASH_REDUCED_HOLD_MS = 100;
const SPLASH_MIN_VISIBLE_HOLD_MS = 220;
const SPLASH_MIN_HARD_CAP_MS = 380;

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function isBootSkippedPathname(): boolean {
  if (typeof window === "undefined") return false;
  const pathname = window.location?.pathname ?? "";
  return PWA_BOOT_SKIP_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function readHasBootCurtain(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.getAttribute(PWA_BOOT_SPLASH_ATTR) === "booting";
}

function readHasSeenSplashInSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage?.getItem(LAUNCH_SPLASH_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function clearBootCurtainAttributes(): void {
  if (typeof document === "undefined") return;
  document.documentElement.removeAttribute(PWA_BOOT_SPLASH_ATTR);
  document.documentElement.removeAttribute(PWA_BOOT_SPLASH_START_ATTR);
}

function readBootElapsedMs(bootStartMs: number | null): number {
  if (bootStartMs === null || !Number.isFinite(bootStartMs)) {
    return 0;
  }
  return Math.max(0, Date.now() - bootStartMs);
}

function readShouldShowStandaloneSplash(): boolean {
  if (!readIsPwaStandalone() || isBootSkippedPathname()) {
    return false;
  }
  return readHasBootCurtain() || !readHasSeenSplashInSession();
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
 * Renders the Bold Terracotta splash reveal strictly for standalone installed PWA launches,
 * handing off seamlessly from the Frame-0 boot curtain and keeping regular web visits at 0ms delay.
 */
export function AppLaunchSplash() {
  const isStandalone = useSyncExternalStore(
    subscribePwaDisplayMode,
    readIsPwaStandalone,
    () => false
  );
  // Capture session eligibility once on mount so marking sessionStorage at exit does not unmount mid-fade.
  const [sessionEligible] = useState<boolean>(() => readShouldShowStandaloneSplash());
  const isActive = isStandalone && (sessionEligible || readHasBootCurtain());
  const [phase, setPhase] = useState<"visible" | "fading" | "done">("visible");
  const [exitMode, setExitMode] = useState<"poised" | "fast">("poised");
  const bootStartRef = useRef<number | null>(null);

  useIsomorphicLayoutEffect(() => {
    if (typeof document === "undefined") {
      return;
    }
    if (bootStartRef.current === null) {
      const rawStart = document.documentElement.getAttribute(PWA_BOOT_SPLASH_START_ATTR);
      if (rawStart) {
        const parsed = Number(rawStart);
        bootStartRef.current = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
      }
    }
    // Clear the pre-hydration curtain only once React's identical Frame-0 splash has committed.
    clearBootCurtainAttributes();
  }, [isActive]);

  useEffect(() => {
    if (!isActive) {
      return;
    }

    const reducedMotion = prefersReducedMotion();
    const bootElapsedMs = readBootElapsedMs(bootStartRef.current);
    const hardCapMs =
      bootStartRef.current !== null
        ? Math.max(SPLASH_MIN_HARD_CAP_MS, SPLASH_HARD_CAP_MS - bootElapsedMs)
        : SPLASH_HARD_CAP_MS;

    let rafId: number | null = null;
    let holdTimer: number | null = null;
    let doneTimer: number | null = null;
    const hardCapTimer = window.setTimeout(() => {
      writePwaStorageItem("session", LAUNCH_SPLASH_STORAGE_KEY, "1");
      setPhase("done");
    }, hardCapMs);

    const startExitSequence = () => {
      const holdMs = reducedMotion
        ? SPLASH_REDUCED_HOLD_MS
        : bootStartRef.current !== null
          ? Math.max(SPLASH_MIN_VISIBLE_HOLD_MS, SPLASH_HOLD_MS - bootElapsedMs)
          : SPLASH_HOLD_MS;
      const exitMs = reducedMotion ? SPLASH_FAST_EXIT_MS : SPLASH_MORPH_MS;
      if (reducedMotion) {
        setExitMode("fast");
      }
      holdTimer = window.setTimeout(() => {
        writePwaStorageItem("session", LAUNCH_SPLASH_STORAGE_KEY, "1");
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
  }, [isActive]);

  if (!isActive || phase === "done") {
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
      }}
      className={cn(
        "bg-primary splash-failsafe pointer-events-none fixed inset-0 z-[var(--z-tooltip)] flex items-center justify-center px-6 text-white will-change-[opacity,transform] select-none",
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
      <div
        aria-hidden="true"
        className="splash-glow-enter pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(circle at 50% 42%, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0) 64%)",
        }}
      />

      <div className="relative flex flex-col items-center">
        <div className="relative flex size-28 items-center justify-center">
          <span
            aria-hidden="true"
            className="splash-pulse-ring absolute -inset-3 rounded-full border-2 border-white/30 bg-white/10"
          />
          <span
            aria-hidden="true"
            className="relative flex size-28 items-center justify-center rounded-full border border-white/25 bg-white/12 shadow-sm"
          >
            <SplashEmblemMark className="size-16 text-white" />
          </span>
        </div>

        <span className="splash-wordmark-enter font-display absolute top-full mt-5 text-3xl font-extrabold tracking-tight whitespace-nowrap text-white sm:text-4xl">
          {brandConfig.name}
        </span>
      </div>

      <div className="splash-tagline-enter absolute inset-x-0 bottom-0 px-6 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <p className="text-center text-xs font-semibold tracking-[0.2em] text-white/80 uppercase">
          {brandConfig.tagline}
        </p>
      </div>
    </div>
  );
}
