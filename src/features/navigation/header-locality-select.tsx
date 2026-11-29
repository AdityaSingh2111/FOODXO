// src/features/navigation/header-locality-select.tsx
// Interactive locality dropdown pill synchronized cleanly with /kitchens?locality=<slug>.
"use client";

import { MapPin } from "lucide-react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui";

export interface HeaderLocalityOption {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}

export interface HeaderLocalitySelectProps {
  /** Active database-driven service localities. */
  readonly localities: readonly HeaderLocalityOption[];
  /** Currently active locality slug (`"all"` or locality slug). */
  readonly value: string;
  /** Handles switching to `"all"` or a specific locality slug. */
  readonly onValueChange: (nextSlug: string) => void;
}

/**
 * Interactive pill select control allowing visitors to scope marketplace kitchens by locality.
 */
export function HeaderLocalitySelect({
  localities,
  value,
  onValueChange,
}: HeaderLocalitySelectProps) {
  return (
    <div className="order-3 basis-full pt-1 sm:order-none sm:basis-auto sm:pt-0">
      <div className="relative w-full sm:w-48 lg:w-52">
        <MapPin
          aria-hidden="true"
          className="text-primary pointer-events-none absolute top-1/2 left-3 z-[1] size-4 -translate-y-1/2"
        />
        <Select value={value} onValueChange={onValueChange}>
          <SelectTrigger
            aria-label="Select locality"
            className="border-border bg-bg/90 rounded-[var(--badge-radius)] pl-9 text-sm font-medium shadow-xs"
          >
            <SelectValue placeholder="All localities" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All localities</SelectItem>
            {localities.map((locality) => (
              <SelectItem key={locality.id} value={locality.slug}>
                {locality.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
