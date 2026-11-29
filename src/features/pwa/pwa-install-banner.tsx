// src/features/pwa/pwa-install-banner.tsx
// Accessible, hydration-safe PWA install prompt supporting Chromium beforeinstallprompt and iOS Safari.
"use client";

import { Download, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

import { BrandLogo } from "@/components/brand/brand-logo";
import { Button } from "@/components/ui";
import { brandConfig } from "@/config/brand";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: readonly string[];
  prompt: () => Promise<void>;
  readonly userChoice: Promise<{ readonly outcome: "accepted" | "dismissed" }>;
}

const DISMISS_STORAGE_KEY = "marketplace_pwa_install_dismissed_v1";
const DISMISS_EVENT = "pwa-install-dismiss-change";

function readDismissedSnapshot(): boolean {
  if (typeof window === "undefined") {
    return true;
  }
  try {
    return window.localStorage.getItem(DISMISS_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function subscribeDismissed(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(DISMISS_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(DISMISS_EVENT, onStoreChange);
  };
}

function readStandaloneSnapshot(): boolean {
  if (typeof window === "undefined") {
    return true;
  }
  const matchStandalone =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;
  const navigatorStandalone =
    (window.navigator as Navigator & { readonly standalone?: boolean }).standalone === true;
  return matchStandalone || navigatorStandalone;
}

function readIosSafariSnapshot(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  const ua = window.navigator.userAgent;
  const isIos = /iphone|ipad|ipod/i.test(ua);
  const isSafari = /safari/i.test(ua) && !/crios|fxios|edgios|opios/i.test(ua);
  return isIos && isSafari;
}

function subscribeStaticClient(onStoreChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const media = window.matchMedia("(display-mode: standalone)");
  media.addEventListener("change", onStoreChange);
  return () => media.removeEventListener("change", onStoreChange);
}

function persistDismissal(): void {
  try {
    window.localStorage.setItem(DISMISS_STORAGE_KEY, "1");
    window.dispatchEvent(new Event(DISMISS_EVENT));
  } catch {
    window.dispatchEvent(new Event(DISMISS_EVENT));
  }
}

/**
 * Renders a compact, dismissible install banner using `brandConfig.shortName` when the browser
 * emits `beforeinstallprompt` or when running in non-standalone iOS Safari.
 */
export function PwaInstallBanner() {
  const isDismissed = useSyncExternalStore(subscribeDismissed, readDismissedSnapshot, () => true);
  const isStandalone = useSyncExternalStore(
    subscribeStaticClient,
    readStandaloneSnapshot,
    () => true
  );
  const isIosSafari = useSyncExternalStore(
    subscribeStaticClient,
    readIosSafariSnapshot,
    () => false
  );

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isPrompting, setIsPrompting] = useState(false);

  useEffect(() => {
    function handleBeforeInstallPrompt(event: Event) {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    }

    function handleAppInstalled() {
      setDeferredPrompt(null);
      persistDismissal();
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  if (isDismissed || isStandalone || (!deferredPrompt && !isIosSafari)) {
    return null;
  }

  async function handleInstallClick() {
    if (!deferredPrompt) return;
    setIsPrompting(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        persistDismissal();
      }
      setDeferredPrompt(null);
    } finally {
      setIsPrompting(false);
    }
  }

  return (
    <aside
      aria-label={`Install ${brandConfig.pwa.shortName}`}
      className="border-border-subtle bg-surface-raised fixed right-3 bottom-20 left-3 z-40 rounded-[var(--card-radius)] border p-3 shadow-lg sm:right-4 sm:bottom-4 sm:left-auto sm:max-w-sm"
    >
      <div className="flex items-start justify-between gap-2.5">
        <BrandLogo variant="icon" size="sm" decorative className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <p className="font-display text-text-primary text-sm font-semibold">
            Install {brandConfig.pwa.shortName}
          </p>
          <p className="text-text-secondary mt-0.5 text-sm leading-snug">
            {deferredPrompt
              ? `Add ${brandConfig.pwa.shortName} to your home screen for quick meal ordering.`
              : `Tap Share then "Add to Home Screen" for quick access to ${brandConfig.pwa.shortName}.`}
          </p>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="md"
          aria-label="Dismiss install banner"
          className="min-w-11 shrink-0 px-2"
          onClick={persistDismissal}
        >
          <X aria-hidden="true" className="size-4" />
        </Button>
      </div>

      {deferredPrompt ? (
        <div className="mt-3 flex justify-end gap-2">
          <Button
            type="button"
            variant="primary"
            size="md"
            isLoading={isPrompting}
            onClick={handleInstallClick}
          >
            <Download aria-hidden="true" className="size-4" />
            <span>Install app</span>
          </Button>
        </div>
      ) : null}
    </aside>
  );
}
