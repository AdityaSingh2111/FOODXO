// src/features/location/leaflet-pin-map.tsx
// Interactive OpenStreetMap pin-drop map built with vanilla Leaflet and a fixed center crosshair.
"use client";

import "leaflet/dist/leaflet.css";
import { LocateFixed, MapPin } from "lucide-react";
import { useEffect, useRef } from "react";

import { Button } from "@/components/ui";

import type { Map as LeafletMap } from "leaflet";

export interface LeafletPinMapProps {
  /** Current map center coordinates synced with the fixed center pin. */
  readonly center: { readonly lat: number; readonly lng: number };
  /** Fired smoothly on `moveend` when the user pans or zooms the map. */
  readonly onCoordinatesChange: (coords: { readonly lat: number; readonly lng: number }) => void;
  /** Optional handler invoked when tapping the 44px+ recenter GPS control. */
  readonly onRecenterClick?: (() => void) | undefined;
  /** Shows loading feedback on the recenter control while GPS detection runs. */
  readonly isLocating?: boolean | undefined;
}

const DEFAULT_ZOOM = 14;
const OSM_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/**
 * Interactive OpenStreetMap pin-drop widget where panning moves the map beneath a fixed center pin.
 */
export function LeafletPinMap({
  center,
  onCoordinatesChange,
  onRecenterClick,
  isLocating = false,
}: LeafletPinMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const onChangeRef = useRef(onCoordinatesChange);
  const initialCenterRef = useRef(center);

  useEffect(() => {
    onChangeRef.current = onCoordinatesChange;
  }, [onCoordinatesChange]);

  useEffect(() => {
    let cancelled = false;
    let resizeTimer: number | undefined;

    async function mountMap() {
      const container = containerRef.current;
      if (!container || mapRef.current) return;

      const L = await import("leaflet");
      if (cancelled || !containerRef.current) return;

      const init = initialCenterRef.current;
      const map = L.map(containerRef.current, {
        center: [init.lat, init.lng],
        zoom: DEFAULT_ZOOM,
        zoomControl: true,
      });

      L.tileLayer(OSM_TILE_URL, {
        attribution: OSM_ATTRIBUTION,
        maxZoom: 19,
      }).addTo(map);

      map.on("moveend", () => {
        const next = map.getCenter();
        onChangeRef.current({ lat: next.lat, lng: next.lng });
      });

      mapRef.current = map;
      resizeTimer = window.setTimeout(() => {
        map.invalidateSize();
      }, 160);
    }

    void mountMap();

    return () => {
      cancelled = true;
      if (resizeTimer !== undefined) {
        window.clearTimeout(resizeTimer);
      }
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const current = map.getCenter();
    if (Math.abs(current.lat - center.lat) > 1e-5 || Math.abs(current.lng - center.lng) > 1e-5) {
      map.setView([center.lat, center.lng], Math.max(map.getZoom(), DEFAULT_ZOOM), {
        animate: true,
      });
    }
  }, [center.lat, center.lng]);

  return (
    <div className="border-border-subtle bg-surface-muted relative h-48 w-full overflow-hidden rounded-[var(--radius-lg)] border sm:h-56">
      <div
        ref={containerRef}
        role="region"
        aria-label="Interactive delivery pin map"
        className="h-full w-full"
      />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[500] flex items-center justify-center"
      >
        <div className="bg-primary text-primary-fg ring-bg flex size-9 -translate-y-4 items-center justify-center rounded-full shadow-md ring-2">
          <MapPin className="size-4" />
        </div>
      </div>

      {onRecenterClick ? (
        <Button
          type="button"
          variant="secondary"
          size="md"
          isLoading={isLocating}
          aria-label="Recenter map to current location"
          onClick={onRecenterClick}
          className="bg-surface-overlay/95 border-border absolute right-2.5 bottom-7 z-[500] min-h-[var(--control-hit-size)] min-w-[var(--control-hit-size)] px-2.5 shadow-sm"
        >
          {!isLocating ? <LocateFixed aria-hidden="true" className="text-primary size-4" /> : null}
        </Button>
      ) : null}
    </div>
  );
}
