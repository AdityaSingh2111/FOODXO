// tests/unit/kitchen-discovery.test.ts
// Unit tests for pure directory filter predicates, URL builder helpers, and deterministic sorting.
import { describe, expect, it } from "vitest";

import {
  EMPTY_DIRECTORY_FILTER_STATE,
  buildDirectoryUrl,
  countActiveDirectoryFilters,
  countSheetDirectoryFilters,
} from "@/features/discovery/directory-filter-url";
import { filterAndSortDiscoveryKitchens } from "@/lib/domain/kitchen-discovery";

import type { DiscoveryKitchenSummary } from "@/lib/domain/kitchen-discovery";

function makeKitchen(overrides: Partial<DiscoveryKitchenSummary> = {}): DiscoveryKitchenSummary {
  return {
    id: "k-1",
    slug: "tiffin-ghar-demo",
    displayName: "Tiffin Ghar Kitchen",
    description: "Homestyle tiffins",
    localityId: "loc-1",
    isAcceptingOrders: true,
    fssaiNumber: "13326011000421",
    distanceKm: 2.5,
    nextSlotLabel: "lunch",
    nextCutoffAt: "2026-12-03T06:30:00.000Z",
    openSlots: ["breakfast", "lunch"],
    coverImageUrl: null,
    isPureVeg: true,
    isVerifiedChef: true,
    dietaryTypes: ["veg"],
    hasTiffinPlans: true,
    lowestPerMealPaise: 12000,
    weeklyMenuPreview: null,
    searchableDishes: ["Rajma Chawal"],
    ...overrides,
  };
}

describe("Kitchen Discovery Filtering, Sorting & Directory URL Helpers", () => {
  it("filters by verified, pure veg, accepting, slot, tiffin, and search query", () => {
    const k1 = makeKitchen({
      id: "1",
      displayName: "Alpha Kitchen",
      isAcceptingOrders: false,
      isVerifiedChef: false,
      isPureVeg: false,
      openSlots: ["dinner"],
      hasTiffinPlans: false,
      searchableDishes: ["Fish Curry"],
    });
    const k2 = makeKitchen({
      id: "2",
      displayName: "Beta Kitchen",
      isAcceptingOrders: true,
      isVerifiedChef: true,
      isPureVeg: true,
      openSlots: ["lunch"],
      hasTiffinPlans: true,
      searchableDishes: ["Rajma Chawal"],
    });

    expect(
      filterAndSortDiscoveryKitchens([k1, k2], { verifiedOnly: true }).map((k) => k.id)
    ).toEqual(["2"]);
    expect(
      filterAndSortDiscoveryKitchens([k1, k2], { pureVegOnly: true }).map((k) => k.id)
    ).toEqual(["2"]);
    expect(
      filterAndSortDiscoveryKitchens([k1, k2], { slotFilter: "dinner" }).map((k) => k.id)
    ).toEqual(["1"]);
    expect(
      filterAndSortDiscoveryKitchens([k1, k2], { searchQuery: "fish" }).map((k) => k.id)
    ).toEqual(["1"]);
  });

  it("applies deterministic sorting for Recommended, Open Now First, and Nearest", () => {
    const pausedClose = makeKitchen({
      id: "1",
      displayName: "Alpha Kitchen",
      isAcceptingOrders: false,
      isVerifiedChef: false,
      hasTiffinPlans: false,
      distanceKm: 0.8,
      nextCutoffAt: "2026-12-03T04:00:00.000Z",
    });
    const openUnverifiedSoon = makeKitchen({
      id: "2",
      displayName: "Beta Kitchen",
      isAcceptingOrders: true,
      isVerifiedChef: false,
      hasTiffinPlans: false,
      distanceKm: 3.0,
      nextCutoffAt: "2026-12-03T05:00:00.000Z",
    });
    const openVerified = makeKitchen({
      id: "3",
      displayName: "Gamma Kitchen",
      isAcceptingOrders: true,
      isVerifiedChef: true,
      hasTiffinPlans: true,
      distanceKm: 1.5,
      nextCutoffAt: "2026-12-03T07:00:00.000Z",
    });

    expect(
      filterAndSortDiscoveryKitchens([pausedClose, openUnverifiedSoon, openVerified], {}).map(
        (k) => k.id
      )
    ).toEqual(["3", "2", "1"]);
    expect(
      filterAndSortDiscoveryKitchens([pausedClose, openUnverifiedSoon, openVerified], {
        sortBy: "open_first",
      }).map((k) => k.id)
    ).toEqual(["2", "3", "1"]);
    expect(
      filterAndSortDiscoveryKitchens([pausedClose, openUnverifiedSoon, openVerified], {
        sortBy: "nearest",
        hasCoordinates: true,
      }).map((k) => k.id)
    ).toEqual(["1", "3", "2"]);
  });

  it("builds canonical URLs and excludes Verified & ?q= from sheetFilterCount", () => {
    const state = {
      ...EMPTY_DIRECTORY_FILTER_STATE,
      verified: true,
      veg: true,
      slot: "lunch",
      q: "thali",
      sort: "open_first",
    };
    expect(countSheetDirectoryFilters(state)).toBe(3);
    expect(countActiveDirectoryFilters(state)).toBe(4);
    expect(buildDirectoryUrl({ ...state, lat: 28.6139, lng: 77.209 })).toBe(
      "/kitchens?lat=28.613900&lng=77.209000&q=thali&verified=1&veg=1&slot=lunch&sort=open_first"
    );
    expect(
      buildDirectoryUrl({ ...state, locality: "green-park", sort: "nearest", lat: 28.6, lng: 77.2 })
    ).toBe("/kitchens?locality=green-park&q=thali&verified=1&veg=1&slot=lunch");
  });
});
