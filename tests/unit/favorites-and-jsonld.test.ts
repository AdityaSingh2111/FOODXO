// tests/unit/favorites-and-jsonld.test.ts
// Unit tests for favorite kitchen toggling, savedOnly discovery filtering, and AggregateRating JSON-LD.

import { beforeEach, describe, expect, it, vi } from "vitest";

const { authorizeMock, getOptionalSessionMock, enforceRateLimitMock, repoMocks } = vi.hoisted(
  () => ({
    authorizeMock: vi.fn(),
    getOptionalSessionMock: vi.fn(),
    enforceRateLimitMock: vi.fn().mockResolvedValue(undefined),
    repoMocks: {
      getApprovedKitchenById: vi.fn(),
      listUserFavoriteKitchenIdsRepo: vi.fn(),
      toggleFavoriteKitchenRepo: vi.fn(),
    },
  })
);

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));
vi.mock("@/server/auth/session", () => ({ getOptionalSessionUser: getOptionalSessionMock }));
vi.mock("@/server/security/rate-limit", () => ({ enforceActionRateLimit: enforceRateLimitMock }));
vi.mock("@/server/data/supabase/server", () => ({
  createServerSupabaseClient: vi.fn().mockResolvedValue({}),
}));
vi.mock("@/server/data/repositories", () => repoMocks);

import { filterAndSortDiscoveryKitchens } from "@/lib/domain/kitchen-discovery";
import { buildKitchenJsonLd } from "@/lib/seo/structured-data";
import { toggleFavoriteKitchen } from "@/server/domains/engagement/favorites.service";

const KITCHEN_ID = "22222222-2222-4222-8222-222222222222";

function makeDiscoveryCard(id: string, slug: string) {
  return {
    id,
    slug,
    displayName: slug,
    description: "Fresh",
    localityId: "l1",
    isAcceptingOrders: true,
    fssaiNumber: null,
    distanceKm: null,
    nextSlotLabel: null,
    nextCutoffAt: null,
    openSlots: [],
    coverImageUrl: null,
    isPureVeg: true,
    isVerifiedChef: true,
    dietaryTypes: ["veg"] as const,
    hasTiffinPlans: false,
    lowestPerMealPaise: null,
    weeklyMenuPreview: null,
    searchableDishes: [],
  };
}

describe("Favorite kitchens, saved filter, and conditional AggregateRating JSON-LD", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authorizeMock.mockResolvedValue({ userId: "cust-1", roles: ["customer"], aal: "aal1" });
  });

  it("toggles favorites, filters savedOnly lists, and omits AggregateRating when reviewCount is 0", async () => {
    repoMocks.getApprovedKitchenById.mockResolvedValue({ id: KITCHEN_ID, status: "approved" });
    repoMocks.toggleFavoriteKitchenRepo.mockResolvedValue({ favorited: true });

    expect(await toggleFavoriteKitchen({ kitchenId: KITCHEN_ID })).toEqual({
      kitchenId: KITCHEN_ID,
      favorited: true,
    });

    const filtered = filterAndSortDiscoveryKitchens(
      [
        makeDiscoveryCard(KITCHEN_ID, "k1"),
        makeDiscoveryCard("99999999-9999-4999-8999-999999999999", "k2"),
      ],
      { savedOnly: true, favoriteKitchenIds: new Set([KITCHEN_ID]) }
    );
    expect(filtered.map((k) => k.id)).toEqual([KITCHEN_ID]);

    const withoutReviews = buildKitchenJsonLd({
      name: "K1",
      description: "Desc",
      url: "https://foodxo.in/kitchens/k1",
      reviewCount: 0,
      avgRating: 0,
    });
    expect("aggregateRating" in withoutReviews).toBe(false);

    const withReviews = buildKitchenJsonLd({
      name: "K1",
      description: "Desc",
      url: "https://foodxo.in/kitchens/k1",
      reviewCount: 14,
      avgRating: 4.8,
    });
    expect(withReviews.aggregateRating).toEqual({
      "@type": "AggregateRating",
      ratingValue: 4.8,
      reviewCount: 14,
      bestRating: 5,
      worstRating: 1,
    });
  });
});
