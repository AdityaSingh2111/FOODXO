// src/lib/location/location-cookie.ts
// Pure TypeScript device-location cookie constants, parsers, and distance formatting safe for SSR and Client.
import { brandConfig } from "@/config/brand";
import { coordinatesSchema, deviceLocationSchema } from "@/lib/validation/location.schema";

import type { DeviceLocationPayload } from "@/lib/validation/location.schema";

export type DeviceLocationSource = "gps" | "pin" | "locality";
export type DeviceLocation = DeviceLocationPayload;

const BRAND_SLUG = brandConfig.shortName
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "_")
  .replace(/^_+|_+$/g, "");

/** Lightweight cookie and storage key synced between Client Components and SSR discovery pages. */
export const DEVICE_LOCATION_COOKIE_NAME = `${BRAND_SLUG || "app"}_loc`;

/**
 * Formats a distance in kilometres into a concise everyday UI label (e.g. `"1.4 km away"`).
 */
export function formatDistanceKm(distanceKm: number): string {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) {
    return "Nearby";
  }
  return `${distanceKm.toFixed(1)} km away`;
}

/**
 * Computes straight-line Earth distance in kilometres between two WGS84 coordinates.
 */
export function computeHaversineKm(latA: number, lngA: number, latB: number, lngB: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(latB - latA);
  const dLng = toRad(lngB - lngA);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(latA)) * Math.cos(toRad(latB)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Builds the canonical area-and-PIN deduplication key matching SQL `area_key` and Demand Radar bucketing.
 */
export function buildWaitlistAreaKey(
  areaLabel: string,
  postalCode?: string | null | undefined
): string {
  const cleanArea = areaLabel.trim().toLowerCase();
  const cleanPin = postalCode?.trim() ?? "";
  return `${cleanArea}::${cleanPin}`;
}

/**
 * Parses and validates raw JSON or URL-encoded cookie value into a `DeviceLocation`, or `null`.
 */
export function parseDeviceLocationCookie(
  rawValue: string | null | undefined
): DeviceLocation | null {
  if (!rawValue || !rawValue.trim()) {
    return null;
  }

  let decoded = rawValue.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    return null;
  }

  try {
    const parsedJson: unknown = JSON.parse(decoded);
    const validated = deviceLocationSchema.safeParse(parsedJson);
    return validated.success ? validated.data : null;
  } catch {
    return null;
  }
}

/**
 * Serialises a `DeviceLocation` into a compact JSON string safe for cookie and `localStorage` persistence.
 */
export function serializeDeviceLocationCookie(location: DeviceLocation): string {
  const validated = deviceLocationSchema.parse(location);
  return JSON.stringify(validated);
}

/**
 * Parses optional `lat` and `lng` query parameter strings into validated coordinates or `null`.
 */
export function parseCoordinatesFromSearchParams(
  latRaw: string | null | undefined,
  lngRaw: string | null | undefined
): { readonly lat: number; readonly lng: number } | null {
  if (!latRaw || !lngRaw) {
    return null;
  }
  const latTrimmed = latRaw.trim();
  const lngTrimmed = lngRaw.trim();
  if (latTrimmed.length === 0 || lngTrimmed.length === 0) {
    return null;
  }

  const parsed = coordinatesSchema.safeParse({
    lat: Number(latTrimmed),
    lng: Number(lngTrimmed),
  });
  return parsed.success ? parsed.data : null;
}
