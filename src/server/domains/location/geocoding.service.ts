// src/server/domains/location/geocoding.service.ts
// Cached zero-cost geocoding proxy backed by OpenStreetMap Nominatim with compliant User-Agent
// and graceful timeout fallback so UI location flows remain resilient offline or under rate limits.
import "server-only";

import { z } from "zod";

import { brandConfig } from "@/config/brand";
import { getServerEnv } from "@/config/env.server";
import { runCached } from "@/server/cache/cache-helpers";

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

const CACHE_TTL_SECONDS = 15 * 60;
const CACHE_TTL_MS = CACHE_TTL_SECONDS * 1000;
const CACHE_MAX_ENTRIES = 500;
const UPSTREAM_TIMEOUT_MS = 4000;
const REDIS_TIMEOUT_MS = 1200;
const FALLBACK_REVERSE_RESULT: ReverseGeocodeResult = {
  areaLabel: "Selected Location",
  postalCode: null,
};

const reverseCache = new Map<string, CacheEntry<ReverseGeocodeResult>>();
const searchCache = new Map<string, CacheEntry<readonly LocationSearchResult[]>>();

const reverseGeocodeResultSchema = z.object({
  areaLabel: z.string().min(1),
  postalCode: z.string().nullable(),
});

const locationSearchResultSchema = z.object({
  label: z.string(),
  sublabel: z.string(),
  lat: z.number().finite(),
  lng: z.number().finite(),
  postalCode: z.string().nullable(),
});

const locationSearchResultsSchema = z.array(locationSearchResultSchema);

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

/** Clears in-isolate geocoding L1 caches (strictly for deterministic unit tests). */
export function resetGeocodingCachesForTests(): void {
  reverseCache.clear();
  searchCache.clear();
}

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

function readUpstashConfig(): { readonly endpoint: string; readonly token: string } | null {
  try {
    const env = getServerEnv();
    if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
      return null;
    }
    return {
      endpoint: `${env.UPSTASH_REDIS_REST_URL.replace(/\/+$/, "")}/pipeline`,
      token: env.UPSTASH_REDIS_REST_TOKEN,
    };
  } catch {
    return null;
  }
}

async function readSharedRedisCache<T>(redisKey: string, schema: z.ZodType<T>): Promise<T | null> {
  const cfg = readUpstashConfig();
  if (!cfg) return null;

  try {
    const response = await fetch(cfg.endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([["GET", redisKey]]),
      signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) return null;

    const payload: unknown = await response.json();
    if (!Array.isArray(payload) || payload.length === 0) return null;
    const first: unknown = payload[0];
    if (typeof first !== "object" || first === null || !("result" in first)) return null;
    const rawResult = first.result;
    if (typeof rawResult !== "string") return null;

    const parsed = schema.safeParse(JSON.parse(rawResult));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function writeSharedRedisCache<T>(redisKey: string, value: T): Promise<void> {
  const cfg = readUpstashConfig();
  if (!cfg) return;

  try {
    await fetch(cfg.endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([["SET", redisKey, JSON.stringify(value), "EX", CACHE_TTL_SECONDS]]),
      signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    // Non-fatal: geocoding succeeds cleanly even if Redis write fails.
  }
}

function buildUserAgent(): string {
  return `${brandConfig.name}/1.0 (${brandConfig.urls.siteUrl})`;
}

async function fetchNominatimJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: {
      "User-Agent": buildUserAgent(),
      "Accept-Language": "en",
    },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`Nominatim responded with HTTP ${String(response.status)}`);
  }
  return response.json();
}

async function resolveWithSharedGeocodeCache<T>(options: {
  readonly localStore: Map<string, CacheEntry<T>>;
  readonly localKey: string;
  readonly redisKey: string;
  readonly cacheTag: string;
  readonly schema: z.ZodType<T>;
  readonly fallback: T;
  readonly loader: () => Promise<T>;
}): Promise<T> {
  const localHit = readCache(options.localStore, options.localKey);
  if (localHit !== null) return localHit;

  try {
    const resolved = await runCached(
      async () => {
        const redisHit = await readSharedRedisCache(options.redisKey, options.schema);
        if (redisHit !== null) return redisHit;

        // Throwing on upstream/validation failures keeps transient errors out of Next.js cache & Redis.
        const fresh = await options.loader();
        await writeSharedRedisCache(options.redisKey, fresh);
        return fresh;
      },
      ["geocode", options.cacheTag, options.localKey],
      { revalidate: CACHE_TTL_SECONDS, tags: ["geocode", `geocode:${options.cacheTag}`] }
    );
    writeCache(options.localStore, options.localKey, resolved);
    return resolved;
  } catch {
    return options.fallback;
  }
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
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
    String(lat)
  )}&lon=${encodeURIComponent(String(lng))}&zoom=16&addressdetails=1`;

  return resolveWithSharedGeocodeCache({
    localStore: reverseCache,
    localKey: cacheKey,
    redisKey: `geo:reverse:${cacheKey}`,
    cacheTag: "reverse",
    schema: reverseGeocodeResultSchema,
    fallback: FALLBACK_REVERSE_RESULT,
    loader: async () => {
      const raw = await fetchNominatimJson(url);
      const parsed = nominatimReverseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error("Invalid Nominatim reverse geocode payload.");
      }
      return {
        areaLabel: formatAreaLabel(parsed.data.address, parsed.data.display_name),
        postalCode: parsed.data.address?.postcode?.trim() || null,
      };
    },
  });
}

/**
 * Searches areas, landmarks, and PIN codes via OpenStreetMap Nominatim with normalised TTL caching.
 */
export async function searchLocationsByQuery(
  query: string
): Promise<readonly LocationSearchResult[]> {
  const normalized = query.trim().toLowerCase().replace(/\s+/g, " ");
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
    query.trim()
  )}&addressdetails=1&limit=6&countrycodes=in`;

  return resolveWithSharedGeocodeCache({
    localStore: searchCache,
    localKey: normalized,
    redisKey: `geo:search:${normalized}`,
    cacheTag: "search",
    schema: locationSearchResultsSchema,
    fallback: [],
    loader: async () => {
      const raw = await fetchNominatimJson(url);
      const parsed = nominatimSearchResponseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error("Invalid Nominatim location search payload.");
      }
      return parsed.data
        .filter((item) => item.lat >= -90 && item.lat <= 90 && item.lon >= -180 && item.lon <= 180)
        .map((item) => ({
          label: item.name?.trim() || formatAreaLabel(item.address, item.display_name),
          sublabel: item.display_name.slice(0, 160),
          lat: item.lat,
          lng: item.lon,
          postalCode: item.address?.postcode?.trim() || null,
        }));
    },
  });
}
