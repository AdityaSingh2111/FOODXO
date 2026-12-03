// tests/unit/catalog-cache.test.ts
// Unit tests for cookie-free unstable_cache wrappers, surgical revalidateTag helpers, and radius resolution.

import { existsSync, mkdirSync, rmSync, writeFileSync } from "fs";
import { join } from "path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { revalidateTagMock, unstableCacheMock, createPublicSupabaseClientMock, repoMocks } =
  vi.hoisted(() => ({
    revalidateTagMock: vi.fn(),
    unstableCacheMock: vi.fn((fn: () => Promise<unknown>) => fn),
    createPublicSupabaseClientMock: vi.fn(),
    repoMocks: {
      listActiveLocalities: vi.fn(),
      listApprovedKitchens: vi.fn(),
      getKitchenBySlug: vi.fn(),
      listPublishedSchedulesWithItemsByKitchen: vi.fn(),
      listActiveTiffinPlansByKitchen: vi.fn(),
      listUpcomingPublishedScheduleCutoffs: vi.fn(),
      batchLoadKitchenDiscoveryEnrichments: vi.fn(),
    },
  }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: revalidateTagMock,
  unstable_cache: unstableCacheMock,
}));
vi.mock("@/server/data/supabase/public", () => ({
  createPublicSupabaseClient: createPublicSupabaseClientMock,
}));
vi.mock("@/server/data/repositories", () => repoMocks);

import { resolveDiscoveryKitchensFromCache } from "@/lib/domain/kitchen-discovery";
import {
  CACHE_TAGS,
  getCachedActiveLocalities,
  getCachedKitchenStorefrontBySlug,
  getCachedPublicKitchens,
  getCachedSitemapEntries,
  revalidateLocalitiesCache,
  revalidatePublicKitchens,
} from "@/server/cache/catalog-cache";

import { checkClientBoundaries } from "../../scripts/check-client-boundaries.mjs";

const FIXTURE_ROOT = join(process.cwd(), "tests", "unit", "__fixtures__", "cache-boundary");

describe("Public catalog unstable_cache & revalidateTag helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createPublicSupabaseClientMock.mockReturnValue({} as never);
    repoMocks.listUpcomingPublishedScheduleCutoffs.mockResolvedValue([]);
    repoMocks.batchLoadKitchenDiscoveryEnrichments.mockResolvedValue(new Map());
  });

  afterEach(() => {
    if (existsSync(FIXTURE_ROOT)) {
      rmSync(FIXTURE_ROOT, { recursive: true, force: true });
    }
  });

  it("registers expected tags and invokes revalidateTag(tag, 'max') on mutations", () => {
    revalidatePublicKitchens("annapurna-rasoi");
    expect(revalidateTagMock).toHaveBeenCalledWith(CACHE_TAGS.publicKitchens, "max");
    expect(revalidateTagMock).toHaveBeenCalledWith(CACHE_TAGS.publicSitemap, "max");
    expect(revalidateTagMock).toHaveBeenCalledWith("kitchen:annapurna-rasoi", "max");

    revalidateTagMock.mockClear();
    revalidateLocalitiesCache();
    expect(revalidateTagMock).toHaveBeenCalledWith(CACHE_TAGS.activeLocalities, "max");
    expect(revalidateTagMock).toHaveBeenCalledWith(CACHE_TAGS.publicKitchens, "max");
    expect(revalidateTagMock).toHaveBeenCalledWith(CACHE_TAGS.publicSitemap, "max");
  });

  it("handles missing env safely (returns empty collections) and forwards keyParts/tags", async () => {
    createPublicSupabaseClientMock.mockReturnValue(null);

    expect(await getCachedActiveLocalities()).toEqual([]);
    expect(await getCachedPublicKitchens()).toEqual([]);
    expect(await getCachedKitchenStorefrontBySlug("annapurna-rasoi", "2026-12-03")).toBeNull();
    expect(await getCachedSitemapEntries()).toEqual({ kitchens: [], localities: [] });

    expect(unstableCacheMock).toHaveBeenCalledWith(expect.any(Function), ["active-localities"], {
      revalidate: 3600,
      tags: [CACHE_TAGS.activeLocalities, CACHE_TAGS.publicSitemap],
    });
    expect(unstableCacheMock).toHaveBeenCalledWith(
      expect.any(Function),
      ["kitchen-storefront", "annapurna-rasoi", "2026-12-03"],
      {
        revalidate: 300,
        tags: ["kitchen:annapurna-rasoi", CACHE_TAGS.publicKitchens],
      }
    );
  });

  it("resolves Haversine radius distances in memory from cached public kitchen snapshots", () => {
    const cachedKitchens = [
      {
        id: "k-near",
        slug: "near-kitchen",
        displayName: "Near Kitchen",
        description: "Close by",
        localityId: "loc-1",
        localityName: "Indiranagar",
        isAcceptingOrders: true,
        fssaiNumber: "12345678901234",
        distanceKm: null,
        nextSlotLabel: null,
        nextCutoffAt: null,
        openSlots: [],
        coverImageUrl: null,
        isPureVeg: true,
        isVerifiedChef: true,
        dietaryTypes: ["veg"] as const,
        hasTiffinPlans: true,
        lowestPerMealPaise: 12000,
        weeklyMenuPreview: null,
        searchableDishes: [],
        latitude: 12.9784,
        longitude: 77.6408,
        deliveryRadiusKm: 5,
        updatedAt: "2026-12-01T00:00:00Z",
      },
      {
        id: "k-far",
        slug: "far-kitchen",
        displayName: "Far Kitchen",
        description: "Too far",
        localityId: "loc-1",
        localityName: "Indiranagar",
        isAcceptingOrders: true,
        fssaiNumber: "12345678901234",
        distanceKm: null,
        nextSlotLabel: null,
        nextCutoffAt: null,
        openSlots: [],
        coverImageUrl: null,
        isPureVeg: false,
        isVerifiedChef: false,
        dietaryTypes: ["veg"] as const,
        hasTiffinPlans: false,
        lowestPerMealPaise: null,
        weeklyMenuPreview: null,
        searchableDishes: [],
        latitude: 13.1986,
        longitude: 77.7066,
        deliveryRadiusKm: 5,
        updatedAt: "2026-12-01T00:00:00Z",
      },
    ];

    const res = resolveDiscoveryKitchensFromCache(cachedKitchens, {
      location: { lat: 12.9716, lng: 77.6412 },
      limit: 20,
    });
    expect(res.isRadiusFiltered).toBe(true);
    expect(res.isUnserviceable).toBe(false);
    expect(res.items.map((i) => i.slug)).toEqual(["near-kitchen"]);
    expect(res.items[0]?.distanceKm).toBeLessThan(1.5);

    const outOfRange = resolveDiscoveryKitchensFromCache(cachedKitchens, {
      location: { lat: 19.076, lng: 72.8777 },
      limit: 20,
    });
    expect(outOfRange.isRadiusFiltered).toBe(true);
    expect(outOfRange.isUnserviceable).toBe(true);
    expect(outOfRange.items).toEqual([]);
  });

  it("blocks 'use client' modules from importing src/server/cache/** via boundary checker", () => {
    const cacheFile = join(FIXTURE_ROOT, "src/server/cache/catalog-cache.ts");
    const clientFile = join(FIXTURE_ROOT, "src/features/leaky-widget.tsx");
    mkdirSync(join(cacheFile, ".."), { recursive: true });
    mkdirSync(join(clientFile, ".."), { recursive: true });
    writeFileSync(cacheFile, `import "server-only";\nexport const x = 1;\n`, "utf8");
    writeFileSync(
      clientFile,
      `"use client";\nimport { x } from "@/server/cache/catalog-cache";\nexport const Leaky = () => x;\n`,
      "utf8"
    );

    const check = checkClientBoundaries(FIXTURE_ROOT);
    expect(check.ok).toBe(false);
    expect(check.violations[0]?.resolvedPath).toBe("server/cache/catalog-cache.ts");
  });
});
