// src/lib/pwa/chunk-recovery.ts
// Client-safe stale-chunk detection, loop-guarded reload, and boundary recovery helpers.
"use client";

import { useEffect } from "react";

const RELOAD_GUARD_KEY = "app:chunk-reload-ts";
const RELOAD_COOLDOWN_MS = 30_000;

/** Extracts a readable string from arbitrary thrown values for chunk-error classification. */
export function extractChunkErrorMessage(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (typeof value === "object" && value !== null && "message" in value) {
    const msg = (value as { readonly message?: unknown }).message;
    return typeof msg === "string" ? msg : "";
  }
  return "";
}

/**
 * Returns `true` when an error reflects a stale or dynamically-failed JS chunk after deploy/rebuild.
 */
export function isDeployChunkError(value: unknown): boolean {
  const message = extractChunkErrorMessage(value);
  return /ChunkLoadError|Loading chunk [^\s]+ failed|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
    message
  );
}

/**
 * Reloads the page at most once per 30 seconds to recover from stale chunk manifests without reload loops.
 * Returns `true` when a reload was triggered and `false` when throttled or unavailable.
 */
export function triggerGuardedChunkReload(): boolean {
  if (typeof window === "undefined") return false;
  const now = Date.now();
  try {
    const prevRaw = window.sessionStorage.getItem(RELOAD_GUARD_KEY);
    const prevTs = prevRaw ? Number(prevRaw) : 0;
    if (Number.isFinite(prevTs) && prevTs > 0 && now - prevTs < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
  } catch {
    // Proceed cleanly even when storage is restricted in private mode.
  }
  window.location.reload();
  return true;
}

/**
 * Formats safe client-boundary diagnostics strictly during `NODE_ENV === "development"` builds;
 * returns `null` in production and test environments so internals are never leaked.
 */
export function formatDevBoundaryError(error: unknown): string | null {
  if (process.env.NODE_ENV !== "development" || error === undefined || error === null) {
    return null;
  }
  const msg = extractChunkErrorMessage(error).trim();
  const digest =
    typeof error === "object" && "digest" in error
      ? (error as { readonly digest?: unknown }).digest
      : undefined;
  const digestPart = typeof digest === "string" && digest.trim() ? `digest: ${digest.trim()}` : "";
  if (msg && digestPart) return `${msg} (${digestPart})`;
  if (msg) return msg;
  if (digestPart) return digestPart;
  return null;
}

/**
 * Auto-recovers once from stale chunk-load failures caught by React route error boundaries.
 */
export function useRouteErrorRecovery(error: unknown): void {
  useEffect(() => {
    if (error === undefined || error === null) return;
    if (isDeployChunkError(error)) {
      triggerGuardedChunkReload();
    }
  }, [error]);
}
