// src/features/pwa/pwa-install-banner.tsx
// Global PWA install orchestrator mounting listeners, guide sheet, and engagement-gated banner.
"use client";

import { Download, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { BrandLogo } from "@/components/brand/brand-logo";
import { Button, toast } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { PwaInstallGuideSheet } from "@/features/pwa/pwa-install-guide-sheet";
import {
  attachPwaInstallListeners,
  dismissInstallBanner,
  openInstallGuide,
  recordPwaPageView,
  triggerNativeInstall,
  usePwaInstall,
} from "@/lib/pwa/pwa-install-store";
import { useHasActiveFloatingDock } from "@/lib/ui/floating-dock-store";

import type { PwaInstallState } from "@/lib/pwa/pwa-install-store";

function resolveBannerDescription(state: PwaInstallState): string {
  if (state.hasNativePrompt) {
    return "Get 1-tap meal ordering, live slot cut-offs, and instant tiffin alerts.";
  }
  if (state.platform === "ios-safari") {
    return `Add ${brandConfig.pwa.shortName} to your iPhone Home Screen for fast 1-tap ordering.`;
  }
  if (state.platform === "ios-webview") {
    return `Open in Safari to add the ${brandConfig.pwa.shortName} app to your Home Screen.`;
  }
  return `Add ${brandConfig.pwa.shortName} to your Mac Dock for instant 1-click access.`;
}

/**
 * Mounts global PWA lifecycle listeners (`beforeinstallprompt`, `appinstalled`, engagement timer),
 * renders the responsive `PwaInstallGuideSheet`, and shows a non-intrusive floating banner only
 * after meaningful engagement (`>= 2` route visits or `>= 25s` active session).
 */
export function PwaInstallBanner() {
  const state = usePwaInstall();
  const hasActiveFloatingDock = useHasActiveFloatingDock();
  const pathname = usePathname();

  useEffect(() => {
    return attachPwaInstallListeners(() => {
      toast.success(
        `${brandConfig.pwa.shortName} installed! Open it anytime from your home screen.`
      );
    });
  }, []);

  useEffect(() => {
    const routePath = pathname ?? (typeof window !== "undefined" ? window.location.pathname : "/");
    recordPwaPageView(routePath);
  }, [pathname]);

  const isEligiblePlatform =
    state.hasNativePrompt ||
    state.platform === "ios-safari" ||
    state.platform === "ios-webview" ||
    state.platform === "macos-safari";

  const showFloatingBanner =
    !hasActiveFloatingDock &&
    !state.isStandalone &&
    !state.isInstalled &&
    !state.isDismissed &&
    !state.isGuideOpen &&
    state.isEngaged &&
    isEligiblePlatform;

  async function handleInstallClick() {
    if (state.hasNativePrompt) {
      const outcome = await triggerNativeInstall();
      if (outcome === "unavailable") {
        openInstallGuide();
      }
      return;
    }
    openInstallGuide();
  }

  return (
    <>
      <PwaInstallGuideSheet />

      {showFloatingBanner ? (
        <aside
          data-testid="pwa-install-banner"
          aria-label={`Install ${brandConfig.pwa.shortName}`}
          className="border-border-subtle bg-surface-raised pointer-events-auto fixed right-3 bottom-20 left-3 z-[var(--z-sticky)] mx-auto w-auto max-w-md rounded-[var(--card-radius)] border p-3.5 shadow-lg lg:right-4 lg:bottom-4 lg:left-auto lg:w-full"
        >
          <div className="flex items-start justify-between gap-2.5">
            <BrandLogo variant="icon" size="sm" decorative className="mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="font-display text-text-primary text-sm font-semibold">
                Install {brandConfig.pwa.shortName}
              </p>
              <p className="text-text-secondary mt-0.5 text-sm leading-snug">
                {resolveBannerDescription(state)}
              </p>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="md"
              aria-label="Dismiss install banner"
              className="min-w-[var(--control-hit-size)] shrink-0 px-0"
              onClick={dismissInstallBanner}
            >
              <X aria-hidden="true" className="size-4" />
            </Button>
          </div>

          <div className="mt-3 flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" size="md" onClick={dismissInstallBanner}>
              Not now
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              isLoading={state.isPrompting}
              onClick={() => void handleInstallClick()}
            >
              <Download aria-hidden="true" className="size-4" />
              <span>Install App</span>
            </Button>
          </div>
        </aside>
      ) : null}
    </>
  );
}
