// src/features/pwa/chunk-error-recovery.tsx
// Loop-guarded client ChunkLoadError recovery reloading stale tabs cleanly after new deployments.
"use client";

import { useEffect } from "react";

import {
  extractChunkErrorMessage,
  isDeployChunkError,
  triggerGuardedChunkReload,
} from "@/lib/pwa/chunk-recovery";

/**
 * Listens globally for dynamic chunk load errors after zero-downtime deploys and triggers
 * at most one automatic reload per 30 seconds to recover cleanly without reload loops.
 */
export function ChunkErrorRecovery() {
  useEffect(() => {
    const handleWindowError = (event: ErrorEvent) => {
      const msg = extractChunkErrorMessage(event.error ?? event.message);
      if (isDeployChunkError(msg)) {
        triggerGuardedChunkReload();
      }
    };

    const handleRejection = (event: PromiseRejectionEvent) => {
      const msg = extractChunkErrorMessage(event.reason);
      if (isDeployChunkError(msg)) {
        triggerGuardedChunkReload();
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
