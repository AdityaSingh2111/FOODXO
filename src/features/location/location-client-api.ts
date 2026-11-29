// src/features/location/location-client-api.ts
// Client-safe helpers for browser geolocation detection and cached geocoding API calls.
"use client";

import { z } from "zod";

import { routes } from "@/config/routes";

export interface ReverseGeocodeClientResult {
  readonly areaLabel: string;
  readonly postalCode: string | null;
}

export interface LocationSearchSuggestion {
  readonly label: string;
  readonly sublabel: string;
  readonly lat: number;
  readonly lng: number;
  readonly postalCode: string | null;
}

export type GpsDetectOutcome =
  | { readonly ok: true; readonly lat: number; readonly lng: number }
  | { readonly ok: false; readonly message: string };

const reverseResponseSchema = z.object({
  areaLabel: z.string().min(1),
  postalCode: z.string().nullable(),
});

const searchResponseSchema = z.object({
  results: z.array(
    z.object({
      label: z.string(),
      sublabel: z.string(),
      lat: z.number(),
      lng: z.number(),
      postalCode: z.string().nullable(),
    })
  ),
});

const FALLBACK_REVERSE: ReverseGeocodeClientResult = {
  areaLabel: "Selected Location",
  postalCode: null,
};

/**
 * Calls `/api/location/reverse` with graceful fallback if network or upstream fails.
 */
export async function fetchReverseGeocode(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<ReverseGeocodeClientResult> {
  try {
    const url = `${routes.api.locationReverse}?lat=${encodeURIComponent(
      lat.toFixed(6)
    )}&lng=${encodeURIComponent(lng.toFixed(6))}`;
    const response = await fetch(url, signal ? { signal } : undefined);
    if (!response.ok) return FALLBACK_REVERSE;
    const raw: unknown = await response.json();
    const parsed = reverseResponseSchema.safeParse(raw);
    return parsed.success ? parsed.data : FALLBACK_REVERSE;
  } catch {
    return FALLBACK_REVERSE;
  }
}

/**
 * Calls `/api/location/search` for debounced area or PIN code autocomplete results.
 */
export async function fetchLocationSuggestions(
  query: string,
  signal?: AbortSignal
): Promise<readonly LocationSearchSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  try {
    const url = `${routes.api.locationSearch}?q=${encodeURIComponent(trimmed)}`;
    const response = await fetch(url, signal ? { signal } : undefined);
    if (!response.ok) return [];
    const raw: unknown = await response.json();
    const parsed = searchResponseSchema.safeParse(raw);
    return parsed.success ? parsed.data.results : [];
  } catch {
    return [];
  }
}

/**
 * Requests the device's current GPS coordinates via the browser Geolocation API
 * with clear, non-technical recovery messages for denied or unavailable states.
 */
export function detectBrowserGpsPosition(): Promise<GpsDetectOutcome> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return Promise.resolve({
      ok: false,
      message: "Location detection is unavailable in this browser. Search your area or drop a pin.",
    });
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          ok: true,
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
      },
      (geoError) => {
        if (geoError.code === geoError.PERMISSION_DENIED) {
          resolve({
            ok: false,
            message:
              "Location access was denied. Allow location in browser settings, search your area, or drop a pin below.",
          });
          return;
        }
        if (geoError.code === geoError.TIMEOUT) {
          resolve({
            ok: false,
            message: "Location request timed out. Try again or drop a pin on the map.",
          });
          return;
        }
        resolve({
          ok: false,
          message: "Could not detect your location. Please search your area or drop a pin.",
        });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });
}
