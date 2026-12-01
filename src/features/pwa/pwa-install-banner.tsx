// src/features/pwa/pwa-install-banner.tsx
// Global PWA install orchestrator mounting native listeners and responsive PwaInstallGuideSheet.
"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { toast } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { PwaInstallGuideSheet } from "@/features/pwa/pwa-install-guide-sheet";
import { attachPwaInstallListeners, recordPwaPageView } from "@/lib/pwa/pwa-install-store";

/**
 * Mounts global PWA lifecycle listeners (`beforeinstallprompt`, `appinstalled`) and the
 * responsive `PwaInstallGuideSheet` opened cleanly from `MobileAccountSheet` and `BrandFooter`
 * without colliding with consumer bottom navigation or floating cart/order bars.
 */
export function PwaInstallBanner() {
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

  return <PwaInstallGuideSheet />;
}
