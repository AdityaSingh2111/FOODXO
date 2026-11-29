// src/lib/location/device-location.ts
// Client-only device location store syncing GPS/pinned coordinates across localStorage, cookie, and React.
"use client";

import { useSyncExternalStore } from "react";

import {
  DEVICE_LOCATION_COOKIE_NAME,
  parseDeviceLocationCookie,
  serializeDeviceLocationCookie,
} from "@/lib/location/location-cookie";
import { deviceLocationSchema } from "@/lib/validation/location.schema";

import type { DeviceLocation, DeviceLocationSource } from "@/lib/location/location-cookie";

export {
  DEVICE_LOCATION_COOKIE_NAME,
  formatDistanceKm,
  parseCoordinatesFromSearchParams,
  parseDeviceLocationCookie,
  serializeDeviceLocationCookie,
} from "@/lib/location/location-cookie";
export type { DeviceLocation, DeviceLocationSource };

const LOCATION_CHANGE_EVENT = `${DEVICE_LOCATION_COOKIE_NAME}:change`;
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

let lastRawSnapshot: string | null = null;
let lastParsedSnapshot: DeviceLocation | null = null;

function readRawCookieValue(): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  const prefix = `${DEVICE_LOCATION_COOKIE_NAME}=`;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return trimmed.slice(prefix.length);
    }
  }
  return null;
}

function readRawStorageSnapshot(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const stored = window.localStorage.getItem(DEVICE_LOCATION_COOKIE_NAME);
    if (stored) {
      return stored;
    }
  } catch {
    // Ignore storage access restrictions in private contexts.
  }

  const fromCookie = readRawCookieValue();
  if (!fromCookie) {
    return null;
  }
  const parsed = parseDeviceLocationCookie(fromCookie);
  return parsed ? JSON.stringify(parsed) : null;
}

/**
 * Returns a referentially stable snapshot of the persisted device location on the client.
 */
export function getDeviceLocationSnapshot(): DeviceLocation | null {
  const raw = readRawStorageSnapshot();
  if (raw === lastRawSnapshot) {
    return lastParsedSnapshot;
  }
  lastRawSnapshot = raw;
  lastParsedSnapshot = raw ? parseDeviceLocationCookie(raw) : null;
  return lastParsedSnapshot;
}

function getServerSnapshot(): DeviceLocation | null {
  return null;
}

function subscribeToDeviceLocation(callback: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === DEVICE_LOCATION_COOKIE_NAME) {
      callback();
    }
  };
  window.addEventListener(LOCATION_CHANGE_EVENT, callback);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(LOCATION_CHANGE_EVENT, callback);
    window.removeEventListener("storage", handleStorage);
  };
}

/**
 * Persists device location in `localStorage` and cookie (`SameSite=Lax`) and notifies subscribers.
 */
export function setDeviceLocation(location: DeviceLocation): void {
  if (typeof window === "undefined") {
    return;
  }
  const serialized = serializeDeviceLocationCookie(location);
  try {
    window.localStorage.setItem(DEVICE_LOCATION_COOKIE_NAME, serialized);
  } catch {
    // Ignore storage quota errors cleanly.
  }

  if (typeof document !== "undefined") {
    const secureFlag = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${DEVICE_LOCATION_COOKIE_NAME}=${encodeURIComponent(serialized)}; path=/; max-age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secureFlag}`;
  }

  lastRawSnapshot = serialized;
  lastParsedSnapshot = deviceLocationSchema.parse(location);
  window.dispatchEvent(new Event(LOCATION_CHANGE_EVENT));
}

/**
 * Clears persisted device location from `localStorage` and cookie and notifies subscribers.
 */
export function clearDeviceLocation(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.removeItem(DEVICE_LOCATION_COOKIE_NAME);
  } catch {
    // Ignore storage restrictions.
  }

  if (typeof document !== "undefined") {
    document.cookie = `${DEVICE_LOCATION_COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax`;
  }

  lastRawSnapshot = null;
  lastParsedSnapshot = null;
  window.dispatchEvent(new Event(LOCATION_CHANGE_EVENT));
}

/**
 * React hook subscribing to the synchronised client device location store without hydration mismatch.
 */
export function useDeviceLocation(): DeviceLocation | null {
  return useSyncExternalStore(
    subscribeToDeviceLocation,
    getDeviceLocationSnapshot,
    getServerSnapshot
  );
}
