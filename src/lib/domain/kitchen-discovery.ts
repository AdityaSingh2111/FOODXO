// src/lib/domain/kitchen-discovery.ts
// Pure domain types, filter predicates, and deterministic sorting for public kitchen discovery.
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
}

export interface KitchenDirectoryFilterCriteria {
  readonly searchQuery?: string | undefined;
  readonly acceptingOnly?: boolean | undefined;
  readonly verifiedOnly?: boolean | undefined;
  readonly pureVegOnly?: boolean | undefined;
  readonly slotFilter?: string | null | undefined;
  readonly tiffinOnly?: boolean | undefined;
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

/**
 * Applies directory filter predicates and deterministic sorting to discovery kitchen summaries.
 */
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
