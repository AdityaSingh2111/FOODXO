// src/features/navigation/header-locality-select.tsx
// Compact single-row locality pill synchronized cleanly with /kitchens?locality=<slug>.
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
 * Compact interactive pill control allowing visitors to scope marketplace kitchens by locality
 * cleanly within a single mobile or desktop header row.
 */
export function HeaderLocalitySelect({
  localities,
  value,
  onValueChange,
}: HeaderLocalitySelectProps) {
  return (
    <div className="min-w-0 flex-1 sm:max-w-52 sm:flex-none lg:w-52">
      <div className="relative w-full">
        <MapPin
          aria-hidden="true"
          className="text-primary pointer-events-none absolute top-1/2 left-2.5 z-[1] size-4 -translate-y-1/2 sm:left-3"
        />
        <Select value={value} onValueChange={onValueChange}>
          <SelectTrigger
            aria-label="Select locality"
            className="border-border bg-bg/90 rounded-[var(--badge-radius)] pr-2.5 pl-8 text-xs font-medium shadow-xs sm:pr-3 sm:pl-9 sm:text-sm"
          >
            <SelectValue placeholder="All areas" />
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
