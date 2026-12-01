// src/features/pwa/install-app-trigger.tsx
// Permanent 44px+ footer install trigger launching native Chromium install or device guide sheet.
"use client";

import { Smartphone } from "lucide-react";

import { openInstallGuide, triggerNativeInstall, usePwaInstall } from "@/lib/pwa/pwa-install-store";
import { cn } from "@/lib/utils/cn";

export interface InstallAppTriggerProps {
  /** Optional class override for list-row vs footer layout adaptation. */
  readonly className?: string | undefined;
  /** Optional trailing icon slot (e.g. ChevronRight inside account sheets). */
  readonly trailingSlot?: React.ReactNode | undefined;
}

/**
 * Permanent install trigger matching footer links or sheet rows that launches native Chromium
 * installation when available or opens the device-specific `PwaInstallGuideSheet`.
 */
export function InstallAppTrigger({ className, trailingSlot }: InstallAppTriggerProps = {}) {
  const state = usePwaInstall();

  if (state.isStandalone) {
    return null;
  }

  async function handleClick() {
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
    <button
      type="button"
      data-testid="footer-install-app-trigger"
      disabled={state.isPrompting}
      aria-busy={state.isPrompting || undefined}
      onClick={() => void handleClick()}
      className={cn(
        "text-text-primary hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] font-medium transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50",
        className
      )}
    >
      <span className="inline-flex items-center gap-2.5">
        <Smartphone aria-hidden="true" className="text-primary size-4 shrink-0" />
        <span>Install App</span>
      </span>
      {trailingSlot}
    </button>
  );
}
