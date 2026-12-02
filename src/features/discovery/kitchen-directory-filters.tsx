// src/features/discovery/kitchen-directory-filters.tsx
// Compact two-button directory control row (Filters + Verified) synced with KitchenFiltersSheet and URL params.
"use client";

import { Loader2, RotateCcw, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useOptimistic, useState, useTransition } from "react";

import { Badge, Button } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import {
  EMPTY_DIRECTORY_FILTER_STATE,
  buildDirectoryUrl,
  collectTransitionPromise,
  countActiveDirectoryFilters,
  countSheetDirectoryFilters,
  toFiltersDraft,
} from "@/features/discovery/directory-filter-url";
import { KitchenFiltersSheet } from "@/features/discovery/kitchen-filters-sheet";
import { clearDeviceLocation } from "@/lib/location/device-location";
import { setVegMode, useSyncUrlVegMode, useVegMode } from "@/lib/preferences/veg-mode";
import { cn } from "@/lib/utils/cn";

import type { DirectoryFilterState } from "@/features/discovery/directory-filter-url";
import type {
  DirectoryLocalityOption,
  KitchenFiltersDraft,
} from "@/features/discovery/kitchen-filters-sheet";

export interface KitchenDirectoryFiltersProps {
  readonly localities?: readonly DirectoryLocalityOption[] | undefined;
  readonly activeLocalitySlug: string | null;
  readonly searchQuery: string;
  readonly acceptingOnly: boolean;
  readonly verifiedOnly?: boolean | undefined;
  readonly vegOnly?: boolean | undefined;
  readonly initialVegMode?: boolean | undefined;
  readonly dietFilter?: string | null | undefined;
  readonly slotFilter?: string | null | undefined;
  readonly tiffinOnly?: boolean | undefined;
  readonly sortBy?: string | null | undefined;
  readonly matchedCount: number;
  readonly activeLat?: number | null | undefined;
  readonly activeLng?: number | null | undefined;
  readonly onFiltersNavigate?: ((nextUrl: string) => void | Promise<void>) | undefined;
}

interface OptimisticDirectoryView {
  readonly filters: DirectoryFilterState;
  readonly pendingKey: "verified" | "sheet" | "clear" | null;
}

/**
 * Compact single-row directory strip rendering strictly `Filters` + `${brandConfig.name} Verified`
 * alongside live result count and conditional `Clear`, synced with `KitchenFiltersSheet` and URL params.
 */
export function KitchenDirectoryFilters({
  localities = [],
  activeLocalitySlug,
  searchQuery,
  acceptingOnly,
  verifiedOnly = false,
  vegOnly = false,
  initialVegMode = false,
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
  const [sheetOpen, setSheetOpen] = useState(false);
  const vegModeStore = useVegMode(initialVegMode);
  const urlVeg = Boolean(vegOnly || dietFilter === "pure_veg");
  useSyncUrlVegMode(urlVeg);

  const currentState: DirectoryFilterState = {
    locality: activeLocalitySlug,
    q: searchQuery,
    accepting: acceptingOnly,
    verified: verifiedOnly,
    veg: urlVeg,
    diet: dietFilter,
    slot: slotFilter,
    tiffin: tiffinOnly,
    sort: sortBy,
  };
  const [optimisticView, setOptimisticView] = useOptimistic<OptimisticDirectoryView>({
    filters: currentState,
    pendingKey: null,
  });

  const effectiveVeg = optimisticView.filters.veg || vegModeStore;
  const sheetFilterCount = countSheetDirectoryFilters(optimisticView.filters, effectiveVeg);
  const activeFilterCount = countActiveDirectoryFilters(optimisticView.filters, effectiveVeg);
  const isClearing = isPending && optimisticView.pendingKey === "clear";
  const isVerifiedPending = isPending && optimisticView.pendingKey === "verified";
  const showClearButton = activeFilterCount > 0 || isClearing;

  const navigateFilters = useCallback(
    (
      next: DirectoryFilterState,
      preserveCoords: boolean,
      pendingKey: OptimisticDirectoryView["pendingKey"]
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

  function handleToggleVerified() {
    void navigateFilters(
      { ...optimisticView.filters, verified: !optimisticView.filters.verified, veg: effectiveVeg },
      true,
      "verified"
    );
  }

  function handleApplySheet(draft: KitchenFiltersDraft) {
    if (draft.veg !== vegModeStore) setVegMode(draft.veg);
    return navigateFilters({ ...draft, q: searchQuery, diet: null }, !draft.locality, "sheet");
  }

  function handleClearAll() {
    if (vegModeStore) setVegMode(false);
    clearDeviceLocation();
    void navigateFilters(EMPTY_DIRECTORY_FILTER_STATE, false, "clear");
  }

  return (
    <div
      aria-busy={isPending || undefined}
      data-testid="kitchen-directory-filters"
      className="border-border-subtle flex flex-wrap items-center justify-between gap-2 border-b pb-2"
    >
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant={sheetFilterCount > 0 ? "secondary" : "outline"}
          size="md"
          aria-haspopup="dialog"
          aria-expanded={sheetOpen}
          aria-label={sheetFilterCount > 0 ? `Filters, ${sheetFilterCount} active` : "Filters"}
          onClick={() => setSheetOpen(true)}
          className="min-h-[var(--control-hit-size)] shrink-0 gap-1.5 rounded-[var(--badge-radius)] px-3.5"
        >
          <SlidersHorizontal aria-hidden="true" className="size-4 shrink-0" />
          <span>Filters</span>
          {sheetFilterCount > 0 ? (
            <Badge variant="accent" className="tabular-nums-currency">
              {sheetFilterCount}
            </Badge>
          ) : null}
        </Button>

        <Button
          type="button"
          variant="outline"
          size="md"
          preventDoubleClick={false}
          aria-pressed={optimisticView.filters.verified}
          aria-busy={isVerifiedPending || undefined}
          onClick={handleToggleVerified}
          className={cn(
            "min-h-[var(--control-hit-size)] shrink-0 gap-1.5 rounded-[var(--badge-radius)] px-3.5",
            optimisticView.filters.verified &&
              "border-success bg-success-bg text-success hover:bg-success-bg/80"
          )}
        >
          {isVerifiedPending ? (
            <Loader2
              aria-hidden="true"
              className="size-4 shrink-0 animate-spin motion-reduce:animate-none"
            />
          ) : (
            <ShieldCheck aria-hidden="true" className="text-success size-4 shrink-0" />
          )}
          <span>{brandConfig.name} Verified</span>
        </Button>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-2">
        <p
          aria-live="polite"
          className="text-text-secondary tabular-nums-currency text-xs font-medium whitespace-nowrap"
        >
          {matchedCount} {matchedCount === 1 ? "kitchen" : "kitchens"}
        </p>

        {showClearButton ? (
          <Button
            type="button"
            variant="ghost"
            size="md"
            disabled={isPending}
            aria-busy={isClearing || undefined}
            onClick={handleClearAll}
            className="text-text-secondary min-h-[var(--control-hit-size)] shrink-0 gap-1 rounded-[var(--badge-radius)] px-2.5 text-xs font-semibold"
          >
            {isClearing ? (
              <Loader2
                aria-hidden="true"
                className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none"
              />
            ) : (
              <RotateCcw aria-hidden="true" className="size-3.5 shrink-0" />
            )}
            <span>{isClearing ? "Clearing..." : "Clear"}</span>
          </Button>
        ) : null}
      </div>

      <KitchenFiltersSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        currentFilters={toFiltersDraft(optimisticView.filters, effectiveVeg)}
        localities={localities}
        hasCoordinates={typeof activeLat === "number" && typeof activeLng === "number"}
        onApply={handleApplySheet}
      />
    </div>
  );
}
