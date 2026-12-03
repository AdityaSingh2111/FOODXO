// src/features/pwa/chunk-error-recovery.tsx
// Loop-guarded client ChunkLoadError recovery reloading stale tabs cleanly after new deployments.
"use client";

import { useEffect } from "react";

const RELOAD_GUARD_KEY = "app:chunk-reload-ts";
const RELOAD_COOLDOWN_MS = 30_000;

function extractErrorMessage(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (typeof value === "object" && value !== null && "message" in value) {
    const msg = (value as { readonly message?: unknown }).message;
    return typeof msg === "string" ? msg : "";
  }
  return "";
}

function isDeployChunkError(message: string): boolean {
  return /ChunkLoadError|Loading chunk [^\s]+ failed|Failed to fetch dynamically imported module/i.test(
    message
  );
}

function triggerGuardedReload(): void {
  if (typeof window === "undefined") return;
  const now = Date.now();
  try {
    const prevRaw = window.sessionStorage.getItem(RELOAD_GUARD_KEY);
    const prevTs = prevRaw ? Number(prevRaw) : 0;
    if (Number.isFinite(prevTs) && prevTs > 0 && now - prevTs < RELOAD_COOLDOWN_MS) {
      return;
    }
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
  } catch {
    // Proceed cleanly even when storage is restricted in private mode.
  }
  window.location.reload();
}

/**
 * Listens globally for dynamic chunk load errors after zero-downtime deploys and triggers
 * at most one automatic reload per 30 seconds to recover cleanly without reload loops.
 */
export function ChunkErrorRecovery() {
  useEffect(() => {
    const handleWindowError = (event: ErrorEvent) => {
      const msg = extractErrorMessage(event.error ?? event.message);
      if (isDeployChunkError(msg)) {
        triggerGuardedReload();
      }
    };

    const handleRejection = (event: PromiseRejectionEvent) => {
      const msg = extractErrorMessage(event.reason);
      if (isDeployChunkError(msg)) {
        triggerGuardedReload();
      }
    };

    window.addEventListener("error", handleWindowError);
    window.addEventListener("unhandledrejection", handleRejection);
    return () => {
      window.removeEventListener("error", handleWindowError);
      window.removeEventListener("unhandledrejection", handleRejection);
    };
  }, []);

  return null;
}
