// src/features/discovery/kitchen-cover-meta-strip.tsx
// Client meta-strip reading saved device_location for live distanceKm on ISR storefront headers.
"use client";

import { ShieldCheck } from "lucide-react";

import { KitchenInfoSheet } from "@/features/discovery/kitchen-info-sheet";
import { useDeviceLocation } from "@/lib/location/device-location";
import { computeHaversineKm } from "@/lib/location/location-cookie";

export interface KitchenCoverMetaStripProps {
  readonly kitchenName: string;
  readonly description: string;
  readonly isAcceptingOrders: boolean;
  readonly isPureVeg: boolean;
  readonly isVerifiedChef: boolean;
  readonly fssaiNumber: string | null;
  readonly localityName?: string | undefined;
  readonly distanceKm?: number | null | undefined;
  readonly kitchenLat?: number | null | undefined;
  readonly kitchenLng?: number | null | undefined;
  readonly kitchenPhotoUrl?: string | null | undefined;
}

/**
 * Renders locality, client-resolved distance, dietary/FSSAI trust labels, and `KitchenInfoSheet`
 * so `/kitchens/[slug]` stays statically ISR-cacheable without server `cookies()`.
 */
export function KitchenCoverMetaStrip({
  kitchenName,
  description,
  isAcceptingOrders,
  isPureVeg,
  isVerifiedChef,
  fssaiNumber,
  localityName,
  distanceKm = null,
  kitchenLat = null,
  kitchenLng = null,
  kitchenPhotoUrl = null,
}: KitchenCoverMetaStripProps) {
  const deviceLocation = useDeviceLocation();
  const computedDistance =
    distanceKm !== null
      ? distanceKm
      : deviceLocation &&
          typeof kitchenLat === "number" &&
          typeof kitchenLng === "number" &&
          Number.isFinite(kitchenLat) &&
          Number.isFinite(kitchenLng)
        ? computeHaversineKm(deviceLocation.lat, deviceLocation.lng, kitchenLat, kitchenLng)
        : null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
      <p className="text-text-secondary tabular-nums-currency flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs font-medium sm:text-sm">
        {localityName ? <span>{localityName}</span> : null}
        {localityName && computedDistance !== null ? <span aria-hidden="true">·</span> : null}
        {computedDistance !== null ? <span>{computedDistance.toFixed(1)} km</span> : null}
        {(localityName || computedDistance !== null) && isPureVeg ? (
          <span aria-hidden="true">·</span>
        ) : null}
        {isPureVeg ? <span className="text-success font-semibold">Pure Veg</span> : null}
        {(localityName || computedDistance !== null || isPureVeg) && fssaiNumber ? (
          <span aria-hidden="true">·</span>
        ) : null}
        {fssaiNumber ? (
          <span className="text-success tabular-nums-currency inline-flex items-center gap-1 font-semibold">
            <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0" />
            <span>{`FSSAI ${fssaiNumber}`}</span>
          </span>
        ) : null}
      </p>

      <KitchenInfoSheet
        kitchenName={kitchenName}
        description={description}
        isAcceptingOrders={isAcceptingOrders}
        isPureVeg={isPureVeg}
        isVerifiedChef={isVerifiedChef}
        fssaiNumber={fssaiNumber}
        localityName={localityName}
        distanceKm={computedDistance}
        kitchenPhotoUrl={kitchenPhotoUrl}
      />
    </div>
  );
}
