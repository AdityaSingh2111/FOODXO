// src/features/discovery/kitchen-directory-filters.tsx
// Streamlined URL-synced directory filter toolbar for /kitchens with quick pills, mobile filter sheet, and reset control.
"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback } from "react";

import { Badge, Button } from "@/components/ui";
import {
  buildDirectoryUrl,
  countActiveDirectoryFilters,
  getQuickDirectoryPills,
} from "@/features/discovery/directory-filter-url";
import { MobileFilterSheet } from "@/features/discovery/mobile-filter-sheet";
import { clearDeviceLocation } from "@/lib/location/device-location";

import type { DirectoryFilterState } from "@/features/discovery/directory-filter-url";

export interface KitchenDirectoryFiltersProps {
  /** Currently selected locality slug (`null` when showing all localities). */
  readonly activeLocalitySlug: string | null;
  /** Active keyword search query (`""` when empty). */
  readonly searchQuery: string;
  /** Whether `"Accepting Orders Now"` filter (`?accepting=1`) is enabled. */
  readonly acceptingOnly: boolean;
  /** Active dietary filter (`"pure_veg"` or `null`). */
  readonly dietFilter?: string | null | undefined;
  /** Active meal slot filter (`"lunch"`, `"dinner"`, or `null`). */
  readonly slotFilter?: string | null | undefined;
  /** Whether `"Tiffin Plans"` (`?tiffin=1`) filter is enabled. */
  readonly tiffinOnly?: boolean | undefined;
  /** Active sort order (`"nearest"`, `"price_asc"`, or `null`). */
  readonly sortBy?: string | null | undefined;
  /** Number of matching kitchens currently rendered in the directory grid. */
  readonly matchedCount: number;
  /** Optional active latitude preserved across filter updates. */
  readonly activeLat?: number | null | undefined;
  /** Optional active longitude preserved across filter updates. */
  readonly activeLng?: number | null | undefined;
  /** Optional navigation callback useful in isolated component tests alongside router.push. */
  readonly onFiltersNavigate?: ((nextUrl: string) => void) | undefined;
}

const PILL_CLASS = "shrink-0 rounded-[var(--badge-radius)]";

const EMPTY_STATE: DirectoryFilterState = {
  locality: null,
  q: "",
  accepting: false,
  diet: null,
  slot: null,
  tiffin: false,
  sort: null,
};

/**
 * Compact filter toolbar keeping `/kitchens` URL query params synced with mobile sheet filters,
 * scrollable dietary/slot/tiffin/accepting pills, reset controls, and live result count.
 */
export function KitchenDirectoryFilters({
  activeLocalitySlug,
  searchQuery,
  acceptingOnly,
  dietFilter = null,
  slotFilter = null,
  tiffinOnly = false,
  sortBy = null,
  matchedCount,
  activeLat,
  activeLng,
  onFiltersNavigate,
}: KitchenDirectoryFiltersProps) {
  const router = useRouter();

  const currentState: DirectoryFilterState = {
    locality: activeLocalitySlug,
    q: searchQuery,
    accepting: acceptingOnly,
    diet: dietFilter,
    slot: slotFilter,
    tiffin: tiffinOnly,
    sort: sortBy,
  };

  const activeFilterCount = countActiveDirectoryFilters(currentState);
  const quickPills = getQuickDirectoryPills(currentState);

  const pushState = useCallback(
    (next: DirectoryFilterState, preserveCoords: boolean) => {
      const targetUrl = buildDirectoryUrl({
        ...next,
        lat: preserveCoords ? activeLat : null,
        lng: preserveCoords ? activeLng : null,
      });
      onFiltersNavigate?.(targetUrl);
      router.push(targetUrl);
    },
    [activeLat, activeLng, onFiltersNavigate, router]
  );

  return (
    <div className="border-border-subtle bg-surface space-y-3 rounded-[var(--card-radius)] border p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <div className="md:hidden">
          <MobileFilterSheet
            dietFilter={dietFilter}
            slotFilter={slotFilter}
            tiffinOnly={tiffinOnly}
            sortBy={sortBy}
            onApply={(filters) => pushState({ ...currentState, ...filters }, true)}
          />
        </div>

        <nav
          aria-label="Quick directory filters"
          className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pb-1"
        >
          {quickPills.map((pill) => (
            <Button
              key={pill.id}
              type="button"
              variant={pill.active ? "primary" : "outline"}
              size="md"
              aria-pressed={pill.active}
              onClick={() => pushState({ ...currentState, ...pill.patch }, true)}
              className={PILL_CLASS}
            >
              {pill.label}
            </Button>
          ))}
        </nav>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p
          aria-live="polite"
          className="text-text-secondary tabular-nums-currency text-xs font-medium"
        >
          Showing {matchedCount} {matchedCount === 1 ? "verified kitchen" : "verified kitchens"}
        </p>

        {activeFilterCount > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="md"
            onClick={() => {
              clearDeviceLocation();
              pushState(EMPTY_STATE, false);
            }}
            className="text-text-secondary shrink-0 gap-1.5"
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            <span>Reset All Filters</span>
            <Badge variant="neutral" className="tabular-nums-currency">
              {activeFilterCount}
            </Badge>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
