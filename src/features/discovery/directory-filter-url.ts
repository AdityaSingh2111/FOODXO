// src/features/discovery/directory-filter-url.ts
// Pure URL query-string builders and quick filter pill metadata for the /kitchens directory.
import { routes } from "@/config/routes";

export interface DirectoryFilterState {
  readonly locality: string | null;
  readonly q: string;
  readonly accepting: boolean;
  readonly diet: string | null;
  readonly slot: string | null;
  readonly tiffin: boolean;
  readonly sort: string | null;
}

export interface QuickDirectoryPill {
  readonly id: string;
  readonly label: string;
  readonly active: boolean;
  readonly patch: Partial<DirectoryFilterState>;
}

/** Builds the canonical `/kitchens` URL preserving active coordinates when no locality slug is chosen. */
export function buildDirectoryUrl(
  params: DirectoryFilterState & {
    readonly lat?: number | null | undefined;
    readonly lng?: number | null | undefined;
  }
): string {
  const qs = new URLSearchParams();
  if (params.locality) {
    qs.set("locality", params.locality);
  } else if (typeof params.lat === "number" && typeof params.lng === "number") {
    qs.set("lat", params.lat.toFixed(6));
    qs.set("lng", params.lng.toFixed(6));
  }
  if (params.q.trim().length > 0) qs.set("q", params.q.trim());
  if (params.accepting) qs.set("accepting", "1");
  if (params.diet) qs.set("diet", params.diet);
  if (params.slot) qs.set("slot", params.slot);
  if (params.tiffin) qs.set("tiffin", "1");
  if (params.sort) qs.set("sort", params.sort);
  const query = qs.toString();
  return query ? `${routes.public.kitchens}?${query}` : routes.public.kitchens;
}

/** Counts currently active filters across search, locality, diet, slot, tiffin, accepting, and sort. */
export function countActiveDirectoryFilters(state: DirectoryFilterState): number {
  return (
    (state.locality ? 1 : 0) +
    (state.accepting ? 1 : 0) +
    (state.q.trim() ? 1 : 0) +
    (state.diet ? 1 : 0) +
    (state.slot ? 1 : 0) +
    (state.tiffin ? 1 : 0) +
    (state.sort ? 1 : 0)
  );
}

/** Generates quick-toggle filter pills matching current query state. */
export function getQuickDirectoryPills(state: DirectoryFilterState): readonly QuickDirectoryPill[] {
  return [
    {
      id: "pure-veg",
      label: "Pure Veg",
      active: state.diet === "pure_veg",
      patch: { diet: state.diet === "pure_veg" ? null : "pure_veg" },
    },
    {
      id: "tiffin",
      label: "Daily Tiffins",
      active: state.tiffin,
      patch: { tiffin: !state.tiffin },
    },
    {
      id: "breakfast",
      label: "Breakfast",
      active: state.slot === "breakfast",
      patch: { slot: state.slot === "breakfast" ? null : "breakfast" },
    },
    {
      id: "lunch",
      label: "Lunch",
      active: state.slot === "lunch",
      patch: { slot: state.slot === "lunch" ? null : "lunch" },
    },
    {
      id: "dinner",
      label: "Dinner",
      active: state.slot === "dinner",
      patch: { slot: state.slot === "dinner" ? null : "dinner" },
    },
    {
      id: "accepting",
      label: "Open now",
      active: state.accepting,
      patch: { accepting: !state.accepting },
    },
    {
      id: "price-asc",
      label: "Lowest Tiffin Price",
      active: state.sort === "price_asc",
      patch: { sort: state.sort === "price_asc" ? null : "price_asc" },
    },
  ];
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  if ((typeof value !== "object" && typeof value !== "function") || value === null) {
    return false;
  }
  return "then" in value && typeof value.then === "function";
}

/**
 * Normalizes navigation callback results into a single settled `Promise<void>` only when
 * any callback returned a thenable, keeping synchronous React transitions synchronous.
 */
export function collectTransitionPromise(results: readonly unknown[]): Promise<void> | undefined {
  const thenables = results.filter(isPromiseLike);
  if (thenables.length === 0) {
    return undefined;
  }
  return Promise.allSettled(thenables).then(() => undefined);
}
