// src/features/pwa/pwa-install-banner.tsx
// Global PWA install orchestrator mounting native listeners and responsive PwaInstallGuideSheet.
"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { toast } from "@/components/ui/toast";
import { brandConfig } from "@/config/brand";
import {
  attachPwaInstallListeners,
  recordPwaPageView,
  usePwaInstall,
} from "@/lib/pwa/pwa-install-store";

const PwaInstallGuideSheet = dynamic(
  () => import("@/features/pwa/pwa-install-guide-sheet").then((mod) => mod.PwaInstallGuideSheet),
  { ssr: false, loading: () => null }
);

/**
 * Mounts global PWA lifecycle listeners (`beforeinstallprompt`, `appinstalled`) and lazy-loads
 * `PwaInstallGuideSheet` only after the user opens installation instructions.
 */
export function PwaInstallBanner() {
  const pathname = usePathname();
  const { isGuideOpen } = usePwaInstall();
  const [hasOpened, setHasOpened] = useState(isGuideOpen);

  if (isGuideOpen && !hasOpened) {
    setHasOpened(true);
  }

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

  return isGuideOpen || hasOpened ? <PwaInstallGuideSheet /> : null;
}
