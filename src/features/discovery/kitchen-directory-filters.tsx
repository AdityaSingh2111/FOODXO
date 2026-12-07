// src/features/discovery/kitchen-directory-filters.tsx
// Compact two-button directory control row (Filters + Verified) synced with KitchenFiltersSheet and URL params.
"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useOptimistic, useState, useTransition } from "react";

import {
  EMPTY_DIRECTORY_FILTER_STATE,
  buildDirectoryUrl,
  collectTransitionPromise,
  countActiveDirectoryFilters,
  countSheetDirectoryFilters,
  toFiltersDraft,
} from "@/features/discovery/directory-filter-url";
import { useOptionalDiscoveryPersonalization } from "@/features/discovery/discovery-personalization-context";
import { KitchenDirectoryFilterButtons } from "@/features/discovery/kitchen-directory-filter-buttons";
import { clearDeviceLocation } from "@/lib/location/device-location";
import { setVegMode, useSyncUrlVegMode, useVegMode } from "@/lib/preferences/veg-mode";

import type { DirectoryFilterState } from "@/features/discovery/directory-filter-url";
import type {
  DirectoryLocalityOption,
  KitchenFiltersDraft,
} from "@/features/discovery/kitchen-filters-sheet";

const KitchenFiltersSheet = dynamic(
  () => import("@/features/discovery/kitchen-filters-sheet").then((mod) => mod.KitchenFiltersSheet),
  { ssr: false, loading: () => null }
);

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
  readonly savedOnly?: boolean | undefined;
  readonly showSavedFilter?: boolean | undefined;
  readonly sortBy?: string | null | undefined;
  readonly matchedCount: number;
  readonly activeLat?: number | null | undefined;
  readonly activeLng?: number | null | undefined;
  readonly onFiltersNavigate?: ((nextUrl: string) => void | Promise<void>) | undefined;
}

interface OptimisticDirectoryView {
  readonly filters: DirectoryFilterState;
  readonly pendingKey: "verified" | "saved" | "sheet" | "clear" | null;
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
  savedOnly = false,
  showSavedFilter = false,
  sortBy = null,
  matchedCount,
  activeLat,
  activeLng,
  onFiltersNavigate,
}: KitchenDirectoryFiltersProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [hasOpenedSheet, setHasOpenedSheet] = useState(false);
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
    saved: savedOnly,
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

  function handleToggleSaved() {
    void navigateFilters(
      { ...optimisticView.filters, saved: !optimisticView.filters.saved, veg: effectiveVeg },
      true,
      "saved"
    );
  }

  function handleApplySheet(draft: KitchenFiltersDraft) {
    if (draft.veg !== vegModeStore) setVegMode(draft.veg);
    return navigateFilters(
      { ...draft, saved: optimisticView.filters.saved, q: searchQuery, diet: null },
      !draft.locality,
      "sheet"
    );
  }

  function handleClearAll() {
    if (vegModeStore) setVegMode(false);
    clearDeviceLocation();
    void navigateFilters(EMPTY_DIRECTORY_FILTER_STATE, false, "clear");
  }

  const personalization = useOptionalDiscoveryPersonalization();
  const effectiveShowSavedFilter = showSavedFilter || Boolean(personalization?.isAuthenticated);

  return (
    <div
      aria-busy={isPending || undefined}
      data-testid="kitchen-directory-filters"
      className="border-border-subtle flex flex-wrap items-center justify-between gap-2 border-b pb-2"
    >
      <KitchenDirectoryFilterButtons
        sheetOpen={sheetOpen}
        sheetFilterCount={sheetFilterCount}
        verifiedActive={optimisticView.filters.verified}
        isVerifiedPending={isVerifiedPending}
        showSavedFilter={effectiveShowSavedFilter}
        savedActive={Boolean(optimisticView.filters.saved)}
        matchedCount={matchedCount}
        showClearButton={showClearButton}
        isPending={isPending}
        isClearing={isClearing}
        onOpenSheet={() => {
          setHasOpenedSheet(true);
          setSheetOpen(true);
        }}
        onToggleVerified={handleToggleVerified}
        onToggleSaved={handleToggleSaved}
        onClearAll={handleClearAll}
      />

      {sheetOpen || hasOpenedSheet ? (
        <KitchenFiltersSheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          currentFilters={toFiltersDraft(optimisticView.filters, effectiveVeg)}
          localities={localities}
          hasCoordinates={typeof activeLat === "number" && typeof activeLng === "number"}
          onApply={handleApplySheet}
        />
      ) : null}
    </div>
  );
}
