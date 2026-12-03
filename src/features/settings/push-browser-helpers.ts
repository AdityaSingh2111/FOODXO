// src/features/settings/push-browser-helpers.ts
// Client browser Push API capability detection and VAPID Uint8Array conversion helpers.
"use client";

export interface BrowserPushSupportSnapshot {
  readonly supported: boolean;
  readonly permission: NotificationPermission | "unsupported";
}

export const SERVER_PUSH_SUPPORT_SNAPSHOT: BrowserPushSupportSnapshot = {
  supported: false,
  permission: "unsupported",
};

let cachedSupport: BrowserPushSupportSnapshot = SERVER_PUSH_SUPPORT_SNAPSHOT;

/** Returns a referentially stable snapshot for React `useSyncExternalStore`. */
export function getBrowserPushSupportSnapshot(): BrowserPushSupportSnapshot {
  if (typeof window === "undefined") return SERVER_PUSH_SUPPORT_SNAPSHOT;
  const supported =
    "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const permission: NotificationPermission | "unsupported" = supported
    ? Notification.permission
    : "unsupported";
  if (cachedSupport.supported === supported && cachedSupport.permission === permission) {
    return cachedSupport;
  }
  cachedSupport = { supported, permission };
  return cachedSupport;
}

export function subscribePushSupportNoop(): () => void {
  return () => {};
}

/** Converts URL-safe base64 VAPID public keys into `Uint8Array<ArrayBuffer>` for `pushManager.subscribe()`. */
export function vapidBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    bytes[i] = raw.charCodeAt(i);
  }
  return bytes;
}
