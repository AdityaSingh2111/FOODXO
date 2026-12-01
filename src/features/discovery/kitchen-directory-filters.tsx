// src/features/discovery/kitchen-directory-filters.tsx
// Streamlined URL-synced directory filter toolbar for /kitchens with quick pills, mobile filter sheet, and reset control.
"use client";

import { Loader2, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useOptimistic, useTransition } from "react";

import { Badge, Button } from "@/components/ui";
import {
  buildDirectoryUrl,
  collectTransitionPromise,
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
  /** Whether `"Open now"` filter (`?accepting=1`) is enabled. */
  readonly acceptingOnly: boolean;
  /** Active dietary filter (`"pure_veg"` or `null`). */
  readonly dietFilter?: string | null | undefined;
  /** Active meal slot filter (`"lunch"`, `"dinner"`, or `null`). */
  readonly slotFilter?: string | null | undefined;
  /** Whether `"Daily Tiffins"` (`?tiffin=1`) filter is enabled. */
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
  readonly onFiltersNavigate?: ((nextUrl: string) => void | Promise<void>) | undefined;
}

interface OptimisticDirectoryView {
  readonly filters: DirectoryFilterState;
  readonly pendingKey: string | null;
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
 * scrollable dietary/slot/tiffin/accepting pills, optimistic 0ms transitions, reset controls, and live result count.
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
  const [isPending, startTransition] = useTransition();

  const currentState: DirectoryFilterState = {
    locality: activeLocalitySlug,
    q: searchQuery,
    accepting: acceptingOnly,
    diet: dietFilter,
    slot: slotFilter,
    tiffin: tiffinOnly,
    sort: sortBy,
  };

  const [optimisticView, setOptimisticView] = useOptimistic<OptimisticDirectoryView>({
    filters: currentState,
    pendingKey: null,
  });

  const activeFilterCount = countActiveDirectoryFilters(optimisticView.filters);
  const quickPills = getQuickDirectoryPills(optimisticView.filters);
  const isClearing = isPending && optimisticView.pendingKey === "clear";
  const showClearButton = activeFilterCount > 0 || isClearing;

  const navigateFilters = useCallback(
    (
      next: DirectoryFilterState,
      preserveCoords: boolean,
      pendingKey: string
    ): Promise<void> | undefined => {
      const targetUrl = buildDirectoryUrl({
        ...next,
        lat: preserveCoords ? activeLat : null,
        lng: preserveCoords ? activeLng : null,
      });

      let pending: Promise<void> | undefined;
      startTransition(() => {
        setOptimisticView({ filters: next, pendingKey });
        pending = collectTransitionPromise([
          onFiltersNavigate?.(targetUrl),
          router.push(targetUrl, { scroll: false }),
        ]);
        return pending;
      });
      return pending;
    },
    [activeLat, activeLng, onFiltersNavigate, router, setOptimisticView]
  );

  function handleClearAll() {
    clearDeviceLocation();
    void navigateFilters(EMPTY_STATE, false, "clear");
  }

  return (
    <div
      aria-busy={isPending || undefined}
      data-testid="kitchen-directory-filters"
      className="border-border-subtle space-y-2.5 border-b pb-3"
    >
      <div className="flex items-center gap-2">
        <div className="md:hidden">
          <MobileFilterSheet
            dietFilter={optimisticView.filters.diet}
            slotFilter={optimisticView.filters.slot}
            tiffinOnly={optimisticView.filters.tiffin}
            sortBy={optimisticView.filters.sort}
            onApply={(filters) =>
              navigateFilters({ ...optimisticView.filters, ...filters }, true, "mobile-filters")
            }
          />
        </div>

        <nav
          aria-label="Quick directory filters"
          className="-mx-4 flex min-w-0 flex-1 scrollbar-none items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0"
        >
          {quickPills.map((pill) => {
            const isPillPending = isPending && optimisticView.pendingKey === pill.id;
            return (
              <Button
                key={pill.id}
                type="button"
                variant={pill.active ? "primary" : "outline"}
                size="md"
                preventDoubleClick={false}
                aria-pressed={pill.active}
                aria-busy={isPillPending || undefined}
                onClick={() =>
                  void navigateFilters({ ...optimisticView.filters, ...pill.patch }, true, pill.id)
                }
                className={PILL_CLASS}
              >
                {isPillPending ? (
                  <Loader2
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none"
                  />
                ) : null}
                <span>{pill.label}</span>
              </Button>
            );
          })}
        </nav>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p
          aria-live="polite"
          className="text-text-secondary tabular-nums-currency text-xs font-medium"
        >
          {matchedCount} {matchedCount === 1 ? "kitchen near you" : "kitchens near you"}
        </p>

        {showClearButton ? (
          <Button
            type="button"
            variant="ghost"
            size="md"
            disabled={isPending}
            aria-busy={isClearing || undefined}
            onClick={handleClearAll}
            className="text-text-secondary shrink-0 gap-1.5"
          >
            {isClearing ? (
              <Loader2
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none"
              />
            ) : (
              <RotateCcw aria-hidden="true" className="size-3.5" />
            )}
            <span>{isClearing ? "Clearing..." : "Clear"}</span>
            {!isClearing ? (
              <Badge variant="neutral" className="tabular-nums-currency">
                {activeFilterCount}
              </Badge>
            ) : null}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
