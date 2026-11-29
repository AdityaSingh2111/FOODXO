// src/features/pwa/pwa-register.tsx
// Client-side /sw.js Service Worker registration gated to production or explicit dev opt-in.
"use client";

import { useEffect } from "react";

/**
 * Silently registers the auth-safe Service Worker (`/sw.js`) in supported browsers
 * during production runtime or when `NEXT_PUBLIC_ENABLE_SW === "true"`.
 */
export function PwaRegister() {
  useEffect(() => {
    const shouldRegister =
      process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_ENABLE_SW === "true";

    if (!shouldRegister || typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    let cancelled = false;
    void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      if (!cancelled) {
        // Non-fatal: PWA offline caching degrades cleanly without blocking UX.
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
