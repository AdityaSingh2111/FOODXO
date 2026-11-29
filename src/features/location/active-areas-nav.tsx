// src/features/location/active-areas-nav.tsx
// Quick-select active locality pill list inside LocationPickerSheet as fallback discovery.
"use client";

import { Button } from "@/components/ui";

import type { HeaderLocalityOption } from "@/features/navigation/marketplace-header";

export interface ActiveAreasNavProps {
  /** Active database-driven service localities. */
  readonly localities: readonly HeaderLocalityOption[];
  /** Currently active locality slug (`"all"` or slug). */
  readonly activeLocalitySlug?: string | undefined;
  /** Whether a GPS/pin location is currently active instead of a locality filter. */
  readonly hasPinnedLocation: boolean;
  /** Handler invoked when visitor picks `"all"` or a locality slug. */
  readonly onSelectLocality: (slug: string) => void;
}

/**
 * Renders 44px+ quick-select locality pills as a seamless fallback inside `LocationPickerSheet`.
 */
export function ActiveAreasNav({
  localities,
  activeLocalitySlug,
  hasPinnedLocation,
  onSelectLocality,
}: ActiveAreasNavProps) {
  if (localities.length === 0) return null;

  return (
    <nav aria-label="Browse active areas" className="border-border-subtle space-y-2 border-t pt-3">
      <p className="text-text-secondary text-xs font-semibold tracking-wide uppercase">
        Browse Active Areas
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={
            !hasPinnedLocation && (!activeLocalitySlug || activeLocalitySlug === "all")
              ? "primary"
              : "outline"
          }
          size="md"
          onClick={() => onSelectLocality("all")}
          className="rounded-[var(--badge-radius)]"
        >
          All Localities
        </Button>
        {localities.map((locality) => (
          <Button
            key={locality.id}
            type="button"
            variant={activeLocalitySlug === locality.slug ? "primary" : "outline"}
            size="md"
            onClick={() => onSelectLocality(locality.slug)}
            className="rounded-[var(--badge-radius)]"
          >
            {locality.name}
          </Button>
        ))}
      </div>
    </nav>
  );
}
