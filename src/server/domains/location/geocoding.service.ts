// src/server/domains/location/geocoding.service.ts
// Cached zero-cost geocoding proxy backed by OpenStreetMap Nominatim with compliant User-Agent
// and graceful timeout fallback so UI location flows remain resilient offline or under rate limits.
import "server-only";

import { z } from "zod";

import { brandConfig } from "@/config/brand";

export interface ReverseGeocodeResult {
  readonly areaLabel: string;
  readonly postalCode: string | null;
}

export interface LocationSearchResult {
  readonly label: string;
  readonly sublabel: string;
  readonly lat: number;
  readonly lng: number;
  readonly postalCode: string | null;
}

interface CacheEntry<T> {
  readonly value: T;
  readonly expiresAt: number;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;
const UPSTREAM_TIMEOUT_MS = 4000;
const FALLBACK_REVERSE_RESULT: ReverseGeocodeResult = {
  areaLabel: "Selected Location",
  postalCode: null,
};

const reverseCache = new Map<string, CacheEntry<ReverseGeocodeResult>>();
const searchCache = new Map<string, CacheEntry<readonly LocationSearchResult[]>>();

const nominatimAddressSchema = z
  .object({
    neighbourhood: z.string().optional(),
    suburb: z.string().optional(),
    quarter: z.string().optional(),
    residential: z.string().optional(),
    village: z.string().optional(),
    town: z.string().optional(),
    city_district: z.string().optional(),
    city: z.string().optional(),
    state_district: z.string().optional(),
    state: z.string().optional(),
    postcode: z.string().optional(),
  })
  .passthrough();

const nominatimReverseSchema = z.object({
  display_name: z.string().optional(),
  address: nominatimAddressSchema.optional(),
});

const nominatimSearchItemSchema = z.object({
  lat: z.coerce.number().finite(),
  lon: z.coerce.number().finite(),
  display_name: z.string(),
  name: z.string().optional(),
  address: nominatimAddressSchema.optional(),
});

const nominatimSearchResponseSchema = z.array(nominatimSearchItemSchema);

function readCache<T>(store: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return null;
  }
  return entry.value;
}

function writeCache<T>(store: Map<string, CacheEntry<T>>, key: string, value: T): void {
  if (store.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey !== undefined) {
      store.delete(oldestKey);
    }
  }
  store.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function buildUserAgent(): string {
  return `${brandConfig.name}/1.0 (${brandConfig.urls.siteUrl})`;
}

function formatAreaLabel(
  address: z.infer<typeof nominatimAddressSchema> | undefined,
  displayName: string | undefined
): string {
  if (address) {
    const primary =
      address.neighbourhood ??
      address.suburb ??
      address.quarter ??
      address.residential ??
      address.village ??
      address.town ??
      address.city_district;
    const secondary = address.city ?? address.state_district ?? address.state;
    const parts = [primary, secondary].filter((p): p is string => Boolean(p && p.trim()));
    const deduped = Array.from(new Set(parts.map((p) => p.trim())));
    if (deduped.length > 0) {
      return deduped.join(", ").slice(0, 120);
    }
  }
  if (displayName && displayName.trim().length > 0) {
    const segments = displayName
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 2);
    if (segments.length > 0) {
      return segments.join(", ").slice(0, 120);
    }
  }
  return FALLBACK_REVERSE_RESULT.areaLabel;
}

/**
 * Reverse-geocodes WGS-84 coordinates via OpenStreetMap Nominatim with 3-decimal TTL caching
 * and graceful fallback when upstream is unreachable.
 */
export async function reverseGeocodeCoordinates(
  lat: number,
  lng: number
): Promise<ReverseGeocodeResult> {
  const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = readCache(reverseCache, cacheKey);
  if (cached) return cached;

  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
    String(lat)
  )}&lon=${encodeURIComponent(String(lng))}&zoom=16&addressdetails=1`;

  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": buildUserAgent(),
        "Accept-Language": "en",
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      cache: "no-store",
    });

    if (!response.ok) {
      return FALLBACK_REVERSE_RESULT;
    }

    const raw: unknown = await response.json();
    const parsed = nominatimReverseSchema.safeParse(raw);
    if (!parsed.success) {
      return FALLBACK_REVERSE_RESULT;
    }

    const result: ReverseGeocodeResult = {
      areaLabel: formatAreaLabel(parsed.data.address, parsed.data.display_name),
      postalCode: parsed.data.address?.postcode?.trim() || null,
    };
    writeCache(reverseCache, cacheKey, result);
    return result;
  } catch {
    return FALLBACK_REVERSE_RESULT;
  }
}

/**
 * Searches areas, landmarks, and PIN codes via OpenStreetMap Nominatim with normalised TTL caching.
 */
export async function searchLocationsByQuery(
  query: string
): Promise<readonly LocationSearchResult[]> {
  const normalized = query.trim().toLowerCase().replace(/\s+/g, " ");
  const cached = readCache(searchCache, normalized);
  if (cached) return cached;

  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
    query.trim()
  )}&addressdetails=1&limit=6&countrycodes=in`;

  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": buildUserAgent(),
        "Accept-Language": "en",
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      cache: "no-store",
    });

    if (!response.ok) {
      return [];
    }

    const raw: unknown = await response.json();
    const parsed = nominatimSearchResponseSchema.safeParse(raw);
    if (!parsed.success) {
      return [];
    }

    const results: LocationSearchResult[] = parsed.data
      .filter((item) => item.lat >= -90 && item.lat <= 90 && item.lon >= -180 && item.lon <= 180)
      .map((item) => ({
        label: item.name?.trim() || formatAreaLabel(item.address, item.display_name),
        sublabel: item.display_name.slice(0, 160),
        lat: item.lat,
        lng: item.lon,
        postalCode: item.address?.postcode?.trim() || null,
      }));

    writeCache(searchCache, normalized, results);
    return results;
  } catch {
    return [];
  }
}
