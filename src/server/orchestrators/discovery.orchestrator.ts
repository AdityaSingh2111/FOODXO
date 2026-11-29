// src/server/orchestrators/discovery.orchestrator.ts
// Cross-domain orchestrator combining PostGIS radius discovery, locality fallback, and upcoming slots.
import "server-only";

import { listPublicKitchenNextSlots } from "@/server/domains/catalog/catalog.service";
import { listPublicKitchens } from "@/server/domains/kitchens/kitchens.service";
import { listNearbyActiveKitchens } from "@/server/domains/location/location.service";

import type { PublicKitchenNextSlot } from "@/server/domains/catalog/catalog.service";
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
}

export interface DiscoveryKitchenResult {
  readonly items: readonly DiscoveryKitchenSummary[];
  readonly isRadiusFiltered: boolean;
  readonly isUnserviceable: boolean;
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
    const nextSlots = await listPublicKitchenNextSlots(nearby.map((k) => k.id)).catch(
      (): Record<string, PublicKitchenNextSlot> => ({})
    );

    return {
      items: nearby.map((kitchen) => {
        const nextSlot = nextSlots[kitchen.id];
        return {
          id: kitchen.id,
          slug: kitchen.slug,
          displayName: kitchen.display_name,
          description: kitchen.description,
          localityId: kitchen.locality_id,
          localityName: kitchen.locality_name,
          isAcceptingOrders: kitchen.is_accepting_orders,
          fssaiNumber: kitchen.fssai_number,
          distanceKm: kitchen.distance_km,
          nextSlotLabel: nextSlot?.mealSlot ?? null,
          nextCutoffAt: nextSlot?.orderCutoffAt ?? null,
        };
      }),
      isRadiusFiltered: true,
      isUnserviceable: nearby.length === 0,
    };
  }

  const kitchens = await listPublicKitchens(localityId);
  const nextSlots = await listPublicKitchenNextSlots(kitchens.map((k) => k.id)).catch(
    (): Record<string, PublicKitchenNextSlot> => ({})
  );

  return {
    items: kitchens.map((kitchen) => {
      const nextSlot = nextSlots[kitchen.id];
      return {
        id: kitchen.id,
        slug: kitchen.slug,
        displayName: kitchen.display_name,
        description: kitchen.description,
        localityId: kitchen.locality_id,
        localityName: localityNameById?.get(kitchen.locality_id),
        isAcceptingOrders: kitchen.is_accepting_orders,
        fssaiNumber: kitchen.fssai_number,
        distanceKm: null,
        nextSlotLabel: nextSlot?.mealSlot ?? null,
        nextCutoffAt: nextSlot?.orderCutoffAt ?? null,
      };
    }),
    isRadiusFiltered: false,
    isUnserviceable: false,
  };
}
