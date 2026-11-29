// src/features/discovery/kitchen-directory-filters.tsx
// Interactive URL-synced directory filters for /kitchens (locality pills, coordinates, accepting-now, search).
"use client";

import { RotateCcw, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { Badge, Button, Input } from "@/components/ui";
import { routes } from "@/config/routes";
import { clearDeviceLocation } from "@/lib/location/device-location";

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
  /** Number of matching kitchens currently rendered in the directory grid. */
  readonly matchedCount: number;
  /** Optional active latitude preserved across search & open-now filter updates. */
  readonly activeLat?: number | null | undefined;
  /** Optional active longitude preserved across search & open-now filter updates. */
  readonly activeLng?: number | null | undefined;
  /** Optional navigation callback useful in isolated component tests alongside router.push. */
  readonly onFiltersNavigate?: ((nextUrl: string) => void) | undefined;
}

function buildDirectoryUrl(params: {
  locality: string | null;
  q: string;
  accepting: boolean;
  lat?: number | null | undefined;
  lng?: number | null | undefined;
}): string {
  const qs = new URLSearchParams();
  if (params.locality) {
    qs.set("locality", params.locality);
  } else if (typeof params.lat === "number" && typeof params.lng === "number") {
    qs.set("lat", params.lat.toFixed(6));
    qs.set("lng", params.lng.toFixed(6));
  }
  if (params.q.trim().length > 0) qs.set("q", params.q.trim());
  if (params.accepting) qs.set("accepting", "1");
  const query = qs.toString();
  return query ? `${routes.public.kitchens}?${query}` : routes.public.kitchens;
}

/**
 * Interactive filter toolbar syncing locality chips, open-orders toggle, and live search
 * cleanly with `/kitchens` URL search parameters.
 */
export function KitchenDirectoryFilters({
  localities,
  activeLocalitySlug,
  searchQuery,
  acceptingOnly,
  matchedCount,
  activeLat,
  activeLng,
  onFiltersNavigate,
}: KitchenDirectoryFiltersProps) {
  const router = useRouter();
  const [draftQuery, setDraftQuery] = useState(searchQuery);
  const debounceTimerRef = useRef<number | null>(null);

  const activeFilterCount =
    (activeLocalitySlug ? 1 : 0) + (acceptingOnly ? 1 : 0) + (searchQuery.trim() ? 1 : 0);

  const clearDebounce = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearDebounce, [clearDebounce]);

  const pushUrl = useCallback(
    (locality: string | null, q: string, accepting: boolean, preserveCoords: boolean) => {
      clearDebounce();
      const targetUrl = buildDirectoryUrl({
        locality,
        q,
        accepting,
        lat: preserveCoords ? activeLat : null,
        lng: preserveCoords ? activeLng : null,
      });
      onFiltersNavigate?.(targetUrl);
      router.push(targetUrl);
    },
    [activeLat, activeLng, clearDebounce, onFiltersNavigate, router]
  );

  function handleQueryInputChange(nextValue: string) {
    setDraftQuery(nextValue);
    clearDebounce();
    if (nextValue.trim() === searchQuery.trim()) return;
    debounceTimerRef.current = window.setTimeout(() => {
      pushUrl(activeLocalitySlug, nextValue, acceptingOnly, true);
    }, 250);
  }

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    pushUrl(activeLocalitySlug, draftQuery, acceptingOnly, true);
  }

  return (
    <div className="border-border-subtle bg-surface space-y-4 rounded-[var(--card-radius)] border p-4 sm:p-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <form
          id="kitchen-search"
          onSubmit={handleSearchSubmit}
          className="flex w-full items-center gap-2 md:max-w-md"
        >
          <div className="relative flex-1">
            <label htmlFor="kitchen-search-input" className="sr-only">
              Search home kitchens
            </label>
            <Input
              id="kitchen-search-input"
              name="q"
              type="search"
              value={draftQuery}
              onChange={(event) => handleQueryInputChange(event.target.value)}
              placeholder="Search kitchens or dishes..."
              className={draftQuery ? "pr-11" : undefined}
            />
            {draftQuery ? (
              <Button
                type="button"
                variant="ghost"
                size="md"
                aria-label="Clear search"
                onClick={() => {
                  setDraftQuery("");
                  pushUrl(activeLocalitySlug, "", acceptingOnly, true);
                }}
                className="text-text-secondary hover:text-text-primary absolute top-0 right-0 min-w-[var(--control-hit-size)] px-0"
              >
                <X aria-hidden="true" className="size-4" />
              </Button>
            ) : null}
          </div>
          <Button type="submit" variant="primary" size="md" className="shrink-0">
            <Search aria-hidden="true" className="size-4" />
            <span>Search</span>
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={acceptingOnly ? "primary" : "outline"}
            size="md"
            aria-pressed={acceptingOnly}
            onClick={() => pushUrl(activeLocalitySlug, draftQuery, !acceptingOnly, true)}
            className="rounded-[var(--badge-radius)]"
          >
            Accepting Orders Now
          </Button>

          {activeFilterCount > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={() => {
                clearDeviceLocation();
                setDraftQuery("");
                pushUrl(null, "", false, false);
              }}
              className="text-text-secondary gap-1.5"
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

      {localities.length > 0 ? (
        <nav aria-label="Filter kitchens by locality" className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={!activeLocalitySlug ? "primary" : "outline"}
            size="md"
            aria-pressed={!activeLocalitySlug}
            onClick={() => {
              clearDeviceLocation();
              pushUrl(null, draftQuery, acceptingOnly, false);
            }}
            className="rounded-[var(--badge-radius)]"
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
                  pushUrl(loc.slug, draftQuery, acceptingOnly, false);
                }}
                className="rounded-[var(--badge-radius)]"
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
