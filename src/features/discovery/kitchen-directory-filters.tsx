// src/features/discovery/kitchen-directory-filters.tsx
// Interactive URL-synced directory toolbar for /kitchens with search, scrollable filter pills,
// mobile Vaul filter sheet, locality chips, and reset controls.
"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";

import { Badge, Button } from "@/components/ui";
import {
  buildDirectoryUrl,
  countActiveDirectoryFilters,
  getQuickDirectoryPills,
} from "@/features/discovery/directory-filter-url";
import { InstantSearchBar } from "@/features/discovery/instant-search-bar";
import { MobileFilterSheet } from "@/features/discovery/mobile-filter-sheet";
import { clearDeviceLocation } from "@/lib/location/device-location";

import type { DirectoryFilterState } from "@/features/discovery/directory-filter-url";

export interface DirectoryLocalityOption {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}

export interface KitchenDirectoryFiltersProps {
  /** Active database-driven service localities. */
  readonly localities: readonly DirectoryLocalityOption[];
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
 * Interactive filter bar keeping URL query params synced with dish search,
 * scrollable dietary/slot/tiffin/accepting pills, mobile bottom-sheet filters, and locality chips.
 */
export function KitchenDirectoryFilters({
  localities,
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
  const [resetNonce, setResetNonce] = useState(0);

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
    <div className="border-border-subtle bg-surface space-y-4 rounded-[var(--card-radius)] border p-4 sm:p-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <InstantSearchBar
          key={resetNonce}
          committedQuery={searchQuery}
          onQueryChange={(q) => pushState({ ...currentState, q }, true)}
          onSubmitQuery={(q) => pushState({ ...currentState, q }, true)}
          className="lg:max-w-md"
        />

        {activeFilterCount > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="md"
            onClick={() => {
              clearDeviceLocation();
              setResetNonce((n) => n + 1);
              pushState(EMPTY_STATE, false);
            }}
            className="text-text-secondary shrink-0 gap-1.5 self-start"
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            <span>Reset All Filters</span>
            <Badge variant="neutral" className="tabular-nums-currency">
              {activeFilterCount}
            </Badge>
          </Button>
        ) : null}
      </div>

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

      {localities.length > 0 ? (
        <nav aria-label="Filter kitchens by locality" className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={!activeLocalitySlug ? "primary" : "outline"}
            size="md"
            aria-pressed={!activeLocalitySlug}
            onClick={() => {
              clearDeviceLocation();
              pushState({ ...currentState, locality: null }, false);
            }}
            className={PILL_CLASS}
          >
            All Localities
          </Button>
          {localities.map((loc) => {
            const active = activeLocalitySlug === loc.slug;
            return (
              <Button
                key={loc.id}
                type="button"
                variant={active ? "primary" : "outline"}
                size="md"
                aria-pressed={active}
                onClick={() => {
                  clearDeviceLocation();
                  pushState({ ...currentState, locality: loc.slug }, false);
                }}
                className={PILL_CLASS}
              >
                {loc.name}
              </Button>
            );
          })}
        </nav>
      ) : null}

      <p
        aria-live="polite"
        className="text-text-secondary tabular-nums-currency text-xs font-medium"
      >
        Showing {matchedCount} {matchedCount === 1 ? "verified kitchen" : "verified kitchens"}
      </p>
    </div>
  );
}
