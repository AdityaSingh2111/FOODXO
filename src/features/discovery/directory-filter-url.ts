// src/features/discovery/directory-filter-url.ts
// Pure URL query-string builders and active filter counters for the /kitchens directory.
import { routes } from "@/config/routes";

export interface DirectoryFilterState {
  readonly locality: string | null;
  readonly q: string;
  readonly accepting: boolean;
  readonly verified: boolean;
  readonly veg: boolean;
  readonly diet?: string | null | undefined;
  readonly slot: string | null;
  readonly tiffin: boolean;
  readonly saved?: boolean | undefined;
  readonly sort: string | null;
}

export const EMPTY_DIRECTORY_FILTER_STATE: DirectoryFilterState = {
  locality: null,
  q: "",
  accepting: false,
  verified: false,
  veg: false,
  diet: null,
  slot: null,
  tiffin: false,
  saved: false,
  sort: null,
};

/** Maps active directory state plus live Veg Mode boolean into `KitchenFiltersSheet` draft shape. */
export function toFiltersDraft(
  state: DirectoryFilterState,
  effectiveVeg: boolean
): {
  readonly sort: string | null;
  readonly accepting: boolean;
  readonly verified: boolean;
  readonly tiffin: boolean;
  readonly slot: string | null;
  readonly veg: boolean;
  readonly locality: string | null;
} {
  return {
    sort: state.sort,
    accepting: state.accepting,
    verified: state.verified,
    tiffin: state.tiffin,
    slot: state.slot,
    veg: effectiveVeg,
    locality: state.locality,
  };
}

/** Builds the canonical `/kitchens` URL preserving active coordinates when no locality slug is chosen. */
export function buildDirectoryUrl(
  params: DirectoryFilterState & {
    readonly lat?: number | null | undefined;
    readonly lng?: number | null | undefined;
  }
): string {
  const qs = new URLSearchParams();
  const hasLocality = Boolean(params.locality);
  const hasCoords = typeof params.lat === "number" && typeof params.lng === "number";

  if (params.locality) {
    qs.set("locality", params.locality);
  } else if (hasCoords && typeof params.lat === "number" && typeof params.lng === "number") {
    qs.set("lat", params.lat.toFixed(6));
    qs.set("lng", params.lng.toFixed(6));
  }

  if (params.q.trim().length > 0) qs.set("q", params.q.trim());
  if (params.accepting) qs.set("accepting", "1");
  if (params.verified) qs.set("verified", "1");
  if (params.veg || params.diet === "pure_veg") qs.set("veg", "1");
  if (params.slot) qs.set("slot", params.slot);
  if (params.tiffin) qs.set("tiffin", "1");
  if (params.saved) qs.set("saved", "1");
  if (params.sort && params.sort !== "recommended") {
    if (params.sort !== "nearest" || (!hasLocality && hasCoords)) {
      qs.set("sort", params.sort);
    }
  }

  const query = qs.toString();
  return query ? `${routes.public.kitchens}?${query}` : routes.public.kitchens;
}

/** Counts active filters managed inside `KitchenFiltersSheet` (excludes Verified pill and `?q=`). */
export function countSheetDirectoryFilters(
  state: Pick<
    DirectoryFilterState,
    "locality" | "accepting" | "veg" | "diet" | "slot" | "tiffin" | "sort"
  >,
  effectiveVeg: boolean = state.veg || state.diet === "pure_veg"
): number {
  return (
    (state.locality ? 1 : 0) +
    (state.accepting ? 1 : 0) +
    (effectiveVeg ? 1 : 0) +
    (state.slot ? 1 : 0) +
    (state.tiffin ? 1 : 0) +
    (state.sort && state.sort !== "recommended" ? 1 : 0)
  );
}

/** Counts all active directory filters including the standalone Verified toggle. */
export function countActiveDirectoryFilters(
  state: DirectoryFilterState,
  effectiveVeg: boolean = state.veg || state.diet === "pure_veg"
): number {
  return (
    countSheetDirectoryFilters(state, effectiveVeg) +
    (state.verified ? 1 : 0) +
    (state.saved ? 1 : 0)
  );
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
