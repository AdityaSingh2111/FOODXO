// src/server/domains/location/request-location.ts
// Server-only helper resolving pinned/GPS coordinates from URL search params or SSR location cookie.
import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";

import { readSingleQueryParam } from "@/lib/auth/safe-redirect";
import {
  DEVICE_LOCATION_COOKIE_NAME,
  parseCoordinatesFromSearchParams,
  parseDeviceLocationCookie,
} from "@/lib/location/location-cookie";

export interface DiscoverySearchParams {
  readonly lat?: string | string[] | undefined;
  readonly lng?: string | string[] | undefined;
  readonly locality?: string | string[] | undefined;
  readonly browse?: string | string[] | undefined;
}

export interface ResolvedDiscoveryLocation {
  readonly lat: number;
  readonly lng: number;
  readonly areaLabel: string;
  readonly postalCode: string | null;
}

const readRequestDeviceLocationCookie = cache(async () => {
  try {
    const cookieStore = await cookies();
    const rawCookie = cookieStore.get(DEVICE_LOCATION_COOKIE_NAME)?.value;
    return parseDeviceLocationCookie(rawCookie);
  } catch {
    return null;
  }
});

/**
 * Resolves active coordinates for SSR discovery pages (`/` and `/kitchens`).
 * Query params (`?lat=&lng=`) take precedence, `?locality=` or `?browse=all` disables cookie
 * radius override, and otherwise a valid persisted location cookie (`gps` or `pin`) is used.
 */
export async function resolveDiscoveryLocation(
  searchParams?: DiscoverySearchParams
): Promise<ResolvedDiscoveryLocation | null> {
  const browseAll = readSingleQueryParam(searchParams?.browse) === "all";
  if (browseAll) {
    return null;
  }

  const urlCoords = parseCoordinatesFromSearchParams(
    readSingleQueryParam(searchParams?.lat),
    readSingleQueryParam(searchParams?.lng)
  );
  const localityParam = readSingleQueryParam(searchParams?.locality)?.trim();
  const cookieLocation = await readRequestDeviceLocationCookie();

  if (urlCoords) {
    const cookieMatchesUrl =
      cookieLocation !== null &&
      Math.abs(cookieLocation.lat - urlCoords.lat) < 0.002 &&
      Math.abs(cookieLocation.lng - urlCoords.lng) < 0.002;

    return {
      lat: urlCoords.lat,
      lng: urlCoords.lng,
      areaLabel: cookieMatchesUrl && cookieLocation ? cookieLocation.label : "Selected Location",
      postalCode: cookieMatchesUrl && cookieLocation ? cookieLocation.postalCode : null,
    };
  }

  if (localityParam) {
    return null;
  }

  if (cookieLocation && (cookieLocation.source === "gps" || cookieLocation.source === "pin")) {
    return {
      lat: cookieLocation.lat,
      lng: cookieLocation.lng,
      areaLabel: cookieLocation.label,
      postalCode: cookieLocation.postalCode,
    };
  }

  return null;
}
