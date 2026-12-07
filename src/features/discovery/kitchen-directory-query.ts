// src/features/discovery/kitchen-directory-query.ts
// Pure searchParams parser translating /kitchens query strings into typed directory filter options.
import { routes } from "@/config/routes";
import { readSingleQueryParam } from "@/lib/auth/safe-redirect";
import {
  filterAndSortDiscoveryKitchens,
  resolveDiscoveryKitchensFromCache,
} from "@/lib/domain/kitchen-discovery";

import type { CachedPublicKitchen, KitchenDirectorySortBy } from "@/lib/domain/kitchen-discovery";
import type { ResolvedDiscoveryLocation } from "@/server/domains/location/request-location";

export interface RawKitchensSearchParams {
  readonly locality?: string | string[] | undefined;
  readonly q?: string | string[] | undefined;
  readonly accepting?: string | string[] | undefined;
  readonly verified?: string | string[] | undefined;
  readonly veg?: string | string[] | undefined;
  readonly lat?: string | string[] | undefined;
  readonly lng?: string | string[] | undefined;
  readonly browse?: string | string[] | undefined;
  readonly diet?: string | string[] | undefined;
  readonly slot?: string | string[] | undefined;
  readonly tiffin?: string | string[] | undefined;
  readonly saved?: string | string[] | undefined;
  readonly sort?: string | string[] | undefined;
  readonly show?: string | string[] | undefined;
}

export const INITIAL_DIRECTORY_RENDER_LIMIT = 15;
export const MAX_DIRECTORY_RENDER_LIMIT = 50;

/** Clamps progressive directory `?show=` batch limit cleanly between 15 and 50 cards. */
export function parseDirectoryRenderLimit(
  rawShow: string | string[] | undefined,
  initialLimit = INITIAL_DIRECTORY_RENDER_LIMIT,
  maxLimit = MAX_DIRECTORY_RENDER_LIMIT
): number {
  const single = readSingleQueryParam(rawShow);
  if (!single) return initialLimit;
  const parsed = Number(single);
  if (!Number.isFinite(parsed) || parsed <= initialLimit) {
    return initialLimit;
  }
  return Math.min(maxLimit, Math.trunc(parsed));
}

const DIRECTORY_PRESERVED_KEYS = [
  "locality",
  "q",
  "accepting",
  "verified",
  "veg",
  "lat",
  "lng",
  "browse",
  "diet",
  "slot",
  "tiffin",
  "saved",
  "sort",
] as const satisfies ReadonlyArray<Exclude<keyof RawKitchensSearchParams, "show">>;

/** Builds a `/kitchens` URL preserving active search params while bumping `?show=`. */
export function buildDirectoryShowMoreUrl(
  resolved: RawKitchensSearchParams,
  nextLimit: number
): string {
  const qs = new URLSearchParams();
  for (const key of DIRECTORY_PRESERVED_KEYS) {
    const single = readSingleQueryParam(resolved[key]);
    if (single !== undefined && single.length > 0) {
      qs.set(key, single);
    }
  }
  qs.set("show", String(nextLimit));
  return `${routes.public.kitchens}?${qs.toString()}`;
}

export interface ParsedKitchenDirectoryQuery {
  readonly localitySlug: string | null;
  readonly searchQuery: string;
  readonly acceptingOnly: boolean;
  readonly verifiedOnly: boolean;
  readonly vegFromUrl: boolean;
  readonly slotFilter: "breakfast" | "lunch" | "dinner" | null;
  readonly tiffinOnly: boolean;
  readonly savedOnly: boolean;
  readonly sortRaw: string | undefined;
}

/** Parses and normalizes directory filter parameters safely from App Router `searchParams`. */
export function parseKitchenDirectoryQuery(
  resolved: RawKitchensSearchParams
): ParsedKitchenDirectoryQuery {
  const slotRaw = readSingleQueryParam(resolved.slot);
  return {
    localitySlug: readSingleQueryParam(resolved.locality)?.trim() || null,
    searchQuery: readSingleQueryParam(resolved.q)?.trim() ?? "",
    acceptingOnly: readSingleQueryParam(resolved.accepting) === "1",
    verifiedOnly: readSingleQueryParam(resolved.verified) === "1",
    vegFromUrl:
      readSingleQueryParam(resolved.veg) === "1" ||
      readSingleQueryParam(resolved.diet) === "pure_veg",
    slotFilter:
      slotRaw === "breakfast" || slotRaw === "lunch" || slotRaw === "dinner" ? slotRaw : null,
    tiffinOnly: readSingleQueryParam(resolved.tiffin) === "1",
    savedOnly: readSingleQueryParam(resolved.saved) === "1",
    sortRaw: readSingleQueryParam(resolved.sort),
  };
}

/** Validates sort param allowing `"nearest"` only when GPS/pinned coordinates are active. */
export function parseDirectorySortParam(
  raw: string | undefined,
  hasCoordinates: boolean
): KitchenDirectorySortBy | null {
  if (raw === "open_first" || raw === "price_asc") return raw;
  if (raw === "nearest" && hasCoordinates) return "nearest";
  return null;
}

/** Computes matched locality, filtered kitchens, and active filter status for `/kitchens`. */
export function buildKitchenDirectoryListing(input: {
  readonly query: ParsedKitchenDirectoryQuery;
  readonly resolvedLocation: ResolvedDiscoveryLocation | null;
  readonly localities: readonly { readonly id: string; readonly slug: string }[];
  readonly cachedKitchens: readonly CachedPublicKitchen[];
  readonly vegModeActive: boolean;
  readonly favoriteSet: ReadonlySet<string>;
}) {
  const { query, resolvedLocation, localities, cachedKitchens, vegModeActive, favoriteSet } = input;
  const sortBy = parseDirectorySortParam(query.sortRaw, Boolean(resolvedLocation));
  const matchedLocality =
    !resolvedLocation && query.localitySlug
      ? localities.find((loc) => loc.slug === query.localitySlug)
      : undefined;
  const activeLocalityIds = new Set(localities.map((loc) => loc.id));

  const discovery =
    !resolvedLocation && query.localitySlug && !matchedLocality
      ? { items: [], isRadiusFiltered: false, isUnserviceable: false }
      : resolveDiscoveryKitchensFromCache(cachedKitchens, {
          location: resolvedLocation,
          localityId: matchedLocality?.id,
          activeLocalityIds,
          limit: 50,
        });

  const filteredKitchens = filterAndSortDiscoveryKitchens(discovery.items, {
    searchQuery: query.searchQuery,
    acceptingOnly: query.acceptingOnly,
    verifiedOnly: query.verifiedOnly,
    pureVegOnly: vegModeActive || query.vegFromUrl,
    slotFilter: query.slotFilter,
    tiffinOnly: query.tiffinOnly,
    savedOnly: query.savedOnly,
    favoriteKitchenIds: favoriteSet,
    sortBy,
    hasCoordinates: Boolean(resolvedLocation),
  });

  const hasFilters = Boolean(
    query.localitySlug ||
    query.searchQuery ||
    query.acceptingOnly ||
    query.verifiedOnly ||
    query.vegFromUrl ||
    vegModeActive ||
    query.slotFilter ||
    query.tiffinOnly ||
    query.savedOnly ||
    sortBy
  );

  return { sortBy, matchedLocality, discovery, filteredKitchens, hasFilters };
}
