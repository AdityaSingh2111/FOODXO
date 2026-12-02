// src/server/orchestrators/discovery.orchestrator.ts
// Cross-domain orchestrator combining PostGIS radius discovery, locality fallback, and catalog signals.
import "server-only";

import { listPublicKitchenDiscoverySignals } from "@/server/domains/catalog/catalog.service";
import { listPublicKitchens } from "@/server/domains/kitchens/kitchens.service";
import { listNearbyActiveKitchens } from "@/server/domains/location/location.service";

import type { TiffinMealSlot, TiffinServiceDays, WeeklyMenu } from "@/lib/validation";
import type { DietaryType } from "@/lib/validation/catalog.schema";
import type { PublicKitchenDiscoverySignal } from "@/server/domains/catalog/catalog.service";
import type { ResolvedDiscoveryLocation } from "@/server/domains/location/request-location";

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

export interface DiscoveryKitchenResult {
  readonly items: readonly DiscoveryKitchenSummary[];
  readonly isRadiusFiltered: boolean;
  readonly isUnserviceable: boolean;
}

const EMPTY_SIGNAL: PublicKitchenDiscoverySignal = {
  nextSlotLabel: null,
  nextCutoffAt: null,
  openSlots: [],
  coverImageUrl: null,
  isPureVeg: false,
  isVerifiedChef: false,
  dietaryTypes: [],
  hasTiffinPlans: false,
  lowestPerMealPaise: null,
  weeklyMenuPreview: null,
  searchableDishes: [],
};

function mergeSignal(
  base: {
    readonly id: string;
    readonly slug: string;
    readonly displayName: string;
    readonly description: string;
    readonly localityId: string;
    readonly localityName?: string | undefined;
    readonly isAcceptingOrders: boolean;
    readonly isPureVeg: boolean;
    readonly fssaiNumber: string | null;
    readonly distanceKm: number | null;
  },
  signal: PublicKitchenDiscoverySignal | undefined
): DiscoveryKitchenSummary {
  const s = signal ?? EMPTY_SIGNAL;
  return {
    ...base,
    nextSlotLabel: s.nextSlotLabel,
    nextCutoffAt: s.nextCutoffAt,
    openSlots: s.openSlots,
    coverImageUrl: s.coverImageUrl,
    isPureVeg: base.isPureVeg || s.isPureVeg,
    isVerifiedChef: s.isVerifiedChef,
    dietaryTypes: s.dietaryTypes,
    hasTiffinPlans: s.hasTiffinPlans,
    lowestPerMealPaise: s.lowestPerMealPaise,
    weeklyMenuPreview: s.weeklyMenuPreview,
    searchableDishes: s.searchableDishes,
  };
}

/**
 * Loads public kitchens either within PostGIS delivery radius of `location` (nearest-first)
 * or filtered by `localityId` / all active localities when no coordinates are active.
 */
export async function loadLocationAwareKitchens(options: {
  readonly location: ResolvedDiscoveryLocation | null;
  readonly localityId?: string | undefined;
  readonly localityNameById?: ReadonlyMap<string, string> | undefined;
  readonly limit?: number | undefined;
}): Promise<DiscoveryKitchenResult> {
  const { location, localityId, localityNameById, limit = 50 } = options;

  if (location) {
    const nearby = await listNearbyActiveKitchens(location.lat, location.lng, limit);
    const signals = await listPublicKitchenDiscoverySignals(nearby.map((k) => k.id)).catch(
      (): Record<string, PublicKitchenDiscoverySignal> => ({})
    );

    return {
      items: nearby.map((kitchen) =>
        mergeSignal(
          {
            id: kitchen.id,
            slug: kitchen.slug,
            displayName: kitchen.display_name,
            description: kitchen.description,
            localityId: kitchen.locality_id,
            localityName: kitchen.locality_name,
            isAcceptingOrders: kitchen.is_accepting_orders,
            isPureVeg: kitchen.is_pure_veg,
            fssaiNumber: kitchen.fssai_number,
            distanceKm: kitchen.distance_km,
          },
          signals[kitchen.id]
        )
      ),
      isRadiusFiltered: true,
      isUnserviceable: nearby.length === 0,
    };
  }

  const kitchens = await listPublicKitchens(localityId);
  const signals = await listPublicKitchenDiscoverySignals(kitchens.map((k) => k.id)).catch(
    (): Record<string, PublicKitchenDiscoverySignal> => ({})
  );

  return {
    items: kitchens.map((kitchen) =>
      mergeSignal(
        {
          id: kitchen.id,
          slug: kitchen.slug,
          displayName: kitchen.display_name,
          description: kitchen.description,
          localityId: kitchen.locality_id,
          localityName: localityNameById?.get(kitchen.locality_id),
          isAcceptingOrders: kitchen.is_accepting_orders,
          isPureVeg: Boolean(kitchen.is_pure_veg),
          fssaiNumber: kitchen.fssai_number,
          distanceKm: null,
        },
        signals[kitchen.id]
      )
    ),
    isRadiusFiltered: false,
    isUnserviceable: false,
  };
}
