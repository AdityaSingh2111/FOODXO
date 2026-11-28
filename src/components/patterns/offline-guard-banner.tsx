// src/components/patterns/offline-guard-banner.tsx
// Hydration-safe connectivity warning banner driven by browser online/offline window events.
"use client";

import { WifiOff } from "lucide-react";
import { useSyncExternalStore } from "react";

import { cn } from "@/lib/utils/cn";

export interface OfflineGuardBannerProps extends Omit<React.ComponentProps<"div">, "children"> {
  /** Custom warning copy displayed when the browser reports no network connectivity. */
  message?: string | undefined;
}

const DEFAULT_OFFLINE_MESSAGE =
  "You appear to be offline. Reconnect before placing orders or submitting UPI UTR details.";

function subscribeConnectivity(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  window.addEventListener("online", onStoreChange);
  window.addEventListener("offline", onStoreChange);

  return () => {
    window.removeEventListener("online", onStoreChange);
    window.removeEventListener("offline", onStoreChange);
  };
}

function getClientOnlineSnapshot(): boolean {
  if (typeof navigator === "undefined") {
    return true;
  }
  return navigator.onLine;
}

function getServerOnlineSnapshot(): boolean {
  return true;
}

/**
 * Displays a non-blocking alert banner whenever the client goes offline so payment
 * and order mutations are clearly contextualised without SSR hydration mismatches.
 */
export function OfflineGuardBanner({
  message = DEFAULT_OFFLINE_MESSAGE,
  className,
  ...props
}: OfflineGuardBannerProps) {
  const isOnline = useSyncExternalStore(
    subscribeConnectivity,
    getClientOnlineSnapshot,
    getServerOnlineSnapshot
  );

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={cn(
        "border-warning/35 bg-warning-bg text-warning flex items-start gap-3 rounded-[var(--card-radius)] border px-4 py-3 font-sans text-sm leading-snug",
        className
      )}
      {...props}
    >
      <WifiOff aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <p className="font-medium">{message}</p>
    </div>
  );
}
