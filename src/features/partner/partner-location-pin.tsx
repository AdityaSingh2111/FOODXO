// src/features/partner/partner-location-pin.tsx
// Assisted GPS detection, area search, and map pin confirmation for Step 1 of partner onboarding.
"use client";

import { LocateFixed, MapPin } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui";
import { DynamicPinMap } from "@/features/location/dynamic-pin-map";
import {
  detectBrowserGpsPosition,
  fetchReverseGeocode,
} from "@/features/location/location-client-api";
import { LocationSearchField } from "@/features/location/location-search-field";

export interface PartnerLocationPinProps {
  readonly latitude: number;
  readonly longitude: number;
  readonly selectedLocalityLabel?: string | undefined;
  readonly onCoordinatesChange: (coords: { lat: number; lng: number }) => void;
}

/**
 * Provides GPS detect button, area autocomplete search, interactive pin map,
 * and clean area confirmation text without exposing raw coordinate decimals.
 */
export function PartnerLocationPin({
  latitude,
  longitude,
  selectedLocalityLabel,
  onCoordinatesChange,
}: PartnerLocationPinProps) {
  const [isLocating, setIsLocating] = useState(false);
  const [pinAreaLabel, setPinAreaLabel] = useState<string | null>(null);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [pinMovedManually, setPinMovedManually] = useState(false);

  async function handleDetectGps() {
    setIsLocating(true);
    setGpsNotice(null);
    const gps = await detectBrowserGpsPosition();
    if (!gps.ok) {
      setIsLocating(false);
      setGpsNotice(gps.message);
      return;
    }

    onCoordinatesChange({ lat: gps.lat, lng: gps.lng });
    setPinMovedManually(false);
    const reverse = await fetchReverseGeocode(gps.lat, gps.lng);
    setPinAreaLabel(reverse.areaLabel);
    setIsLocating(false);
  }

  const resolvedLabel =
    pinAreaLabel ?? (!pinMovedManually && selectedLocalityLabel ? selectedLocalityLabel : null);
  const statusCopy = resolvedLabel
    ? `Kitchen pin set · ${resolvedLabel}`
    : "Kitchen pin set on map";

  return (
    <div className="border-border-subtle bg-surface-muted/40 space-y-3 rounded-[var(--radius-lg)] border p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-text-primary flex items-center gap-1.5 text-sm font-medium">
          <MapPin aria-hidden="true" className="text-primary size-4 shrink-0" />
          <span>{statusCopy}</span>
        </p>

        <Button
          type="button"
          variant="outline"
          size="md"
          isLoading={isLocating}
          loadingText="Detecting GPS…"
          onClick={() => void handleDetectGps()}
        >
          <LocateFixed aria-hidden="true" className="size-4" />
          <span>Detect My Kitchen GPS</span>
        </Button>
      </div>

      <LocationSearchField
        onSelectSuggestion={(suggestion) => {
          onCoordinatesChange({ lat: suggestion.lat, lng: suggestion.lng });
          setPinAreaLabel(suggestion.label);
          setPinMovedManually(false);
          setGpsNotice(null);
        }}
      />

      {gpsNotice ? (
        <p role="alert" className="text-warning text-xs font-medium">
          {gpsNotice}
        </p>
      ) : null}

      <DynamicPinMap
        center={{ lat: latitude, lng: longitude }}
        isLocating={isLocating}
        onRecenterClick={() => void handleDetectGps()}
        onCoordinatesChange={(coords) => {
          onCoordinatesChange(coords);
          setPinMovedManually(true);
          setPinAreaLabel(null);
        }}
      />
    </div>
  );
}
