// src/features/location/location-picker-sheet.tsx
// Responsive Zomato-style delivery location picker with 1-tap GPS, search, Leaflet pin-drop, and active areas.
"use client";

import { LocateFixed, Navigation } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { Badge, Button, ResponsiveModal } from "@/components/ui";
import { routes } from "@/config/routes";
import { ActiveAreasNav } from "@/features/location/active-areas-nav";
import { DynamicPinMap } from "@/features/location/dynamic-pin-map";
import {
  detectBrowserGpsPosition,
  fetchReverseGeocode,
} from "@/features/location/location-client-api";
import { LocationSearchField } from "@/features/location/location-search-field";
import {
  clearDeviceLocation,
  setDeviceLocation,
  useDeviceLocation,
} from "@/lib/location/device-location";

import type { LocationSearchSuggestion } from "@/features/location/location-client-api";
import type { HeaderLocalityOption } from "@/features/navigation/marketplace-header";
import type { DeviceLocation } from "@/lib/location/device-location";

export interface LocationPickerSheetProps {
  /** Controlled open state. */
  readonly open: boolean;
  /** Handler invoked when open state changes. */
  readonly onOpenChange: (open: boolean) => void;
  /** Active database-driven service localities shown as quick fallback pills. */
  readonly localities: readonly HeaderLocalityOption[];
  /** Currently active locality slug (`"all"` or slug). */
  readonly activeLocalitySlug?: string | undefined;
  /** Optional callback fired when visitor chooses an active area fallback pill. */
  readonly onLocalityChange?: ((localitySlug: string) => void) | undefined;
  /** Optional callback fired when visitor confirms GPS or pinned coordinates. */
  readonly onLocationConfirmed?: ((location: DeviceLocation) => void) | undefined;
}

const DEFAULT_PIN_COORDS = { lat: 28.6139, lng: 77.209 } as const;

type DraftPinLocation = Omit<DeviceLocation, "source">;

function resolveFallbackDraft(saved: DeviceLocation | null): DraftPinLocation {
  return saved
    ? { lat: saved.lat, lng: saved.lng, label: saved.label, postalCode: saved.postalCode }
    : { ...DEFAULT_PIN_COORDS, label: "Selected Location", postalCode: null };
}

/**
 * Responsive delivery location picker combining 1-tap GPS detection, area/PIN search,
 * interactive Leaflet pin-drop confirmation, and active locality quick-select pills.
 */
export function LocationPickerSheet({
  open,
  onOpenChange,
  localities,
  activeLocalitySlug,
  onLocalityChange,
  onLocationConfirmed,
}: LocationPickerSheetProps) {
  const router = useRouter();
  const savedLocation = useDeviceLocation();

  const [draftOverride, setDraftOverride] = useState<DraftPinLocation | null>(null);
  const [isDetectingGps, setIsDetectingGps] = useState(false);
  const [isResolvingPin, setIsResolvingPin] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const reverseTimerRef = useRef<number | null>(null);

  const activeDraft = draftOverride ?? resolveFallbackDraft(savedLocation);

  useEffect(() => {
    return () => {
      if (reverseTimerRef.current !== null) window.clearTimeout(reverseTimerRef.current);
    };
  }, []);

  const handleSheetOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        setDraftOverride(null);
        setGpsError(null);
      }
      onOpenChange(nextOpen);
    },
    [onOpenChange]
  );

  const commitCoordinates = useCallback(
    (location: DeviceLocation) => {
      setDeviceLocation(location);
      onLocationConfirmed?.(location);
      handleSheetOpenChange(false);
      const targetUrl = `${routes.public.kitchens}?lat=${location.lat.toFixed(6)}&lng=${location.lng.toFixed(6)}`;
      const currentUrl =
        typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : "";
      if (currentUrl === targetUrl) {
        router.refresh();
        return;
      }
      router.push(targetUrl);
    },
    [handleSheetOpenChange, onLocationConfirmed, router]
  );

  async function handleUseCurrentLocation(applyImmediately: boolean) {
    setGpsError(null);
    setIsDetectingGps(true);
    const outcome = await detectBrowserGpsPosition();
    if (!outcome.ok) {
      setIsDetectingGps(false);
      setGpsError(outcome.message);
      return;
    }

    const geo = await fetchReverseGeocode(outcome.lat, outcome.lng);
    setIsDetectingGps(false);
    const next: DraftPinLocation = {
      lat: outcome.lat,
      lng: outcome.lng,
      label: geo.areaLabel,
      postalCode: geo.postalCode,
    };
    setDraftOverride(next);
    if (applyImmediately) commitCoordinates({ ...next, source: "gps" });
  }

  const handleMapCenterChange = useCallback(
    (coords: { readonly lat: number; readonly lng: number }) => {
      setDraftOverride((prev) => ({
        lat: coords.lat,
        lng: coords.lng,
        label: prev?.label ?? savedLocation?.label ?? "Selected Location",
        postalCode: prev?.postalCode ?? savedLocation?.postalCode ?? null,
      }));
      if (reverseTimerRef.current !== null) window.clearTimeout(reverseTimerRef.current);
      reverseTimerRef.current = window.setTimeout(async () => {
        setIsResolvingPin(true);
        const geo = await fetchReverseGeocode(coords.lat, coords.lng);
        setDraftOverride({
          lat: coords.lat,
          lng: coords.lng,
          label: geo.areaLabel,
          postalCode: geo.postalCode,
        });
        setIsResolvingPin(false);
      }, 350);
    },
    [savedLocation]
  );

  function handleSelectSuggestion(item: LocationSearchSuggestion) {
    setDraftOverride({
      lat: item.lat,
      lng: item.lng,
      label: item.label,
      postalCode: item.postalCode,
    });
    setGpsError(null);
  }

  function handleSelectLocality(slug: string) {
    clearDeviceLocation();
    onLocalityChange?.(slug);
    handleSheetOpenChange(false);
  }

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={handleSheetOpenChange}
      title="Set delivery location"
      description="Detect your location, search an area or PIN code, or drop a pin on the map."
      className="sm:max-w-xl"
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <Button
            type="button"
            variant="primary"
            size="md"
            isLoading={isDetectingGps}
            onClick={() => void handleUseCurrentLocation(true)}
            className="w-full justify-center gap-2"
          >
            {!isDetectingGps ? <LocateFixed aria-hidden="true" className="size-4" /> : null}
            <span>{isDetectingGps ? "Detecting location..." : "Use Current Location"}</span>
          </Button>
          {gpsError ? (
            <p
              role="alert"
              className="border-error/30 bg-error-bg text-error rounded-[var(--radius-md)] border px-3 py-2 text-xs leading-relaxed"
            >
              {gpsError}
            </p>
          ) : null}
        </div>

        <LocationSearchField onSelectSuggestion={handleSelectSuggestion} />

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-text-secondary flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
              <Navigation aria-hidden="true" className="size-3.5" />
              <span>Drop Pin on Map</span>
            </span>
            <Badge variant="neutral" className="max-w-[60%] truncate">
              {isResolvingPin ? "Updating area..." : activeDraft.label}
            </Badge>
          </div>
          <DynamicPinMap
            center={{ lat: activeDraft.lat, lng: activeDraft.lng }}
            onCoordinatesChange={handleMapCenterChange}
            onRecenterClick={() => void handleUseCurrentLocation(false)}
            isLocating={isDetectingGps}
          />
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={() =>
              commitCoordinates({
                lat: activeDraft.lat,
                lng: activeDraft.lng,
                label: activeDraft.label,
                postalCode: activeDraft.postalCode,
                source: "pin",
              })
            }
            className="w-full"
          >
            Confirm This Location
          </Button>
        </div>

        <ActiveAreasNav
          localities={localities}
          activeLocalitySlug={activeLocalitySlug}
          hasPinnedLocation={Boolean(savedLocation)}
          onSelectLocality={handleSelectLocality}
        />
      </div>
    </ResponsiveModal>
  );
}
