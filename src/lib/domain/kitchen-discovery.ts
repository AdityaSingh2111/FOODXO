// src/lib/domain/kitchen-discovery.ts
// Pure domain types, radius resolution, filter predicates, and deterministic sorting for public kitchen discovery.
import { computeHaversineKm } from "@/lib/location/location-cookie";

import type { TiffinMealSlot, TiffinServiceDays, WeeklyMenu } from "@/lib/validation";
import type { DietaryType } from "@/lib/validation/catalog.schema";

export type KitchenDirectorySortBy = "recommended" | "open_first" | "nearest" | "price_asc";

export interface DiscoveryKitchenSummary {
  readonly id: string;
  readonly slug: string;
  readonly displayName: string;
  readonly description: string;
  readonly localityId: string;
  readonly localityName?: string | undefined;
  readonly isAcceptingOrders: boolean;
  readonly fssaiNumber: string | null;
  readonly distanceKm: number | null;
  readonly nextSlotLabel: string | null;
  readonly nextCutoffAt: string | null;
  readonly openSlots: readonly string[];
  readonly coverImageUrl: string | null;
  readonly isPureVeg: boolean;
  readonly isVerifiedChef: boolean;
  readonly dietaryTypes: readonly DietaryType[];
  readonly hasTiffinPlans: boolean;
  readonly lowestPerMealPaise: number | null;
  readonly weeklyMenuPreview: {
    readonly planName: string;
    readonly mealSlot: TiffinMealSlot;
    readonly serviceDays?: TiffinServiceDays | undefined;
    readonly menu: WeeklyMenu;
  } | null;
  readonly searchableDishes: readonly string[];
  readonly avgRating?: number | undefined;
  readonly reviewCount?: number | undefined;
  readonly reliabilityScore?: number | null | undefined;
}

export interface CachedPublicKitchen extends DiscoveryKitchenSummary {
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly deliveryRadiusKm: number;
  readonly updatedAt: string;
}

export interface KitchenDirectoryFilterCriteria {
  readonly searchQuery?: string | undefined;
  readonly acceptingOnly?: boolean | undefined;
  readonly verifiedOnly?: boolean | undefined;
  readonly pureVegOnly?: boolean | undefined;
  readonly slotFilter?: string | null | undefined;
  readonly tiffinOnly?: boolean | undefined;
  readonly savedOnly?: boolean | undefined;
  readonly favoriteKitchenIds?: ReadonlySet<string> | undefined;
  readonly sortBy?: KitchenDirectorySortBy | null | undefined;
  readonly hasCoordinates?: boolean | undefined;
}

function compareNullableAsc(a: number | null, b: number | null): number {
  const numA = a !== null && Number.isFinite(a) ? a : null;
  const numB = b !== null && Number.isFinite(b) ? b : null;
  if (numA === null && numB === null) return 0;
  if (numA === null) return 1;
  if (numB === null) return -1;
  return numA - numB;
}

function parseTimestampOrNull(iso: string | null): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/** Resolves radius-filtered or locality-filtered kitchens cleanly in memory from cached public records. */
export function resolveDiscoveryKitchensFromCache(
  kitchens: readonly CachedPublicKitchen[],
  options: {
    readonly location: { readonly lat: number; readonly lng: number } | null;
    readonly localityId?: string | undefined;
    readonly activeLocalityIds?: ReadonlySet<string> | undefined;
    readonly limit?: number | undefined;
  }
): {
  readonly items: readonly DiscoveryKitchenSummary[];
  readonly isRadiusFiltered: boolean;
  readonly isUnserviceable: boolean;
} {
  const limit = options.limit ?? 50;
  if (options.location) {
    const origin = options.location;
    const nearby = kitchens
      .filter((k) => !options.activeLocalityIds || options.activeLocalityIds.has(k.localityId))
      .flatMap((kitchen): readonly DiscoveryKitchenSummary[] => {
        if (kitchen.latitude === null || kitchen.longitude === null) return [];
        const rawKm = computeHaversineKm(
          origin.lat,
          origin.lng,
          kitchen.latitude,
          kitchen.longitude
        );
        const distanceKm = Math.round(rawKm * 100) / 100;
        if (distanceKm > kitchen.deliveryRadiusKm) return [];
        return [{ ...kitchen, distanceKm }];
      })
      .sort(
        (a, b) =>
          compareNullableAsc(a.distanceKm, b.distanceKm) ||
          Number(b.isAcceptingOrders) - Number(a.isAcceptingOrders) ||
          a.displayName.localeCompare(b.displayName)
      )
      .slice(0, limit);

    return { items: nearby, isRadiusFiltered: true, isUnserviceable: nearby.length === 0 };
  }

  const items = options.localityId
    ? kitchens.filter((kitchen) => kitchen.localityId === options.localityId)
    : [...kitchens];
  return { items: items.slice(0, limit), isRadiusFiltered: false, isUnserviceable: false };
}

/** Applies directory filter predicates and deterministic sorting to discovery kitchen summaries. */
export function filterAndSortDiscoveryKitchens(
  items: readonly DiscoveryKitchenSummary[],
  criteria: KitchenDirectoryFilterCriteria
): DiscoveryKitchenSummary[] {
  const normalizedQuery = (criteria.searchQuery ?? "").trim().toLowerCase();
  const filtered = items.filter((kitchen) => {
    if (criteria.acceptingOnly && !kitchen.isAcceptingOrders) return false;
    if (criteria.verifiedOnly && !kitchen.isVerifiedChef) return false;
    if (criteria.pureVegOnly && !kitchen.isPureVeg) return false;
    if (criteria.slotFilter && !kitchen.openSlots.includes(criteria.slotFilter)) return false;
    if (criteria.tiffinOnly && !kitchen.hasTiffinPlans) return false;
    if (criteria.savedOnly && !criteria.favoriteKitchenIds?.has(kitchen.id)) return false;
    if (!normalizedQuery) return true;

    const matchesKitchen =
      kitchen.displayName.toLowerCase().includes(normalizedQuery) ||
      kitchen.description.toLowerCase().includes(normalizedQuery);
    const matchesDish = kitchen.searchableDishes.some((dish) =>
      dish.toLowerCase().includes(normalizedQuery)
    );
    return matchesKitchen || matchesDish;
  });

  const sortBy = criteria.sortBy ?? "recommended";
  return [...filtered].sort((a, b) => {
    if (sortBy === "price_asc") {
      return (
        compareNullableAsc(a.lowestPerMealPaise, b.lowestPerMealPaise) ||
        a.displayName.localeCompare(b.displayName)
      );
    }
    if (sortBy === "nearest" && criteria.hasCoordinates) {
      return (
        compareNullableAsc(a.distanceKm, b.distanceKm) ||
        Number(b.isAcceptingOrders) - Number(a.isAcceptingOrders) ||
        a.displayName.localeCompare(b.displayName)
      );
    }
    if (sortBy === "open_first") {
      return (
        Number(b.isAcceptingOrders) - Number(a.isAcceptingOrders) ||
        Number(b.openSlots.length > 0) - Number(a.openSlots.length > 0) ||
        compareNullableAsc(
          parseTimestampOrNull(a.nextCutoffAt),
          parseTimestampOrNull(b.nextCutoffAt)
        ) ||
        a.displayName.localeCompare(b.displayName)
      );
    }
    return (
      Number(b.isAcceptingOrders) - Number(a.isAcceptingOrders) ||
      Number(b.isVerifiedChef) - Number(a.isVerifiedChef) ||
      Number(b.hasTiffinPlans) - Number(a.hasTiffinPlans) ||
      compareNullableAsc(a.distanceKm, b.distanceKm) ||
      a.displayName.localeCompare(b.displayName)
    );
  });
}
