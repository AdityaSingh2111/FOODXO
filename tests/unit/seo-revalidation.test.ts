// tests/unit/seo-revalidation.test.ts
// Verifies centralized SEO cache-tag-first invalidation, full path fan-out, and Server Action wiring.

import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  events,
  revalidateTagMock,
  revalidatePathMock,
  getCachedActiveLocalitiesMock,
  getCachedPublicKitchensMock,
  toggleChefAcceptingOrdersMock,
} = vi.hoisted(() => {
  const recorded: string[] = [];
  return {
    events: recorded,
    revalidateTagMock: vi.fn((tag: string) => {
      recorded.push(`tag:${tag}`);
    }),
    revalidatePathMock: vi.fn((path: string) => {
      recorded.push(`path:${path}`);
    }),
    getCachedActiveLocalitiesMock: vi.fn(),
    getCachedPublicKitchensMock: vi.fn(),
    toggleChefAcceptingOrdersMock: vi.fn(),
  };
});

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: revalidateTagMock,
  revalidatePath: revalidatePathMock,
}));
vi.mock("@/server/data/repositories", () => ({
  batchLoadKitchenDiscoveryEnrichments: vi.fn(),
  createLocality: vi.fn(),
  getKitchenBySlug: vi.fn(),
  getLocalityById: vi.fn(),
  getLocalityBySlug: vi.fn(),
  listActiveLocalities: vi.fn(),
  listActiveTiffinPlansByKitchen: vi.fn(),
  listAllLocalities: vi.fn(),
  listApprovedKitchens: vi.fn(),
  listPublishedSchedulesWithItemsByKitchen: vi.fn(),
  listUpcomingPublishedScheduleCutoffs: vi.fn(),
  listVisibleKitchenReviewsRepo: vi.fn(),
  setLocalityActive: vi.fn(),
  toPublicKitchenReviewView: vi.fn(),
  updateLocality: vi.fn(),
}));
vi.mock("@/server/cache/catalog-cache", async (importOriginal) => {
  const actual = await importOriginal<typeof CatalogCacheType>();
  return {
    ...actual,
    getCachedActiveLocalities: getCachedActiveLocalitiesMock,
    getCachedPublicKitchens: getCachedPublicKitchensMock,
  };
});
vi.mock("@/server/domains/catalog/catalog.service", () => ({
  publishChefSchedule: vi.fn(),
  upsertChefMenuItem: vi.fn(),
}));
vi.mock("@/server/domains/kitchens/kitchens.service", () => ({
  toggleChefAcceptingOrders: toggleChefAcceptingOrdersMock,
  updateChefKitchenCoverImage: vi.fn(),
}));

import { toggleKitchenAcceptingOrdersAction } from "@/server/actions/catalog.actions";
import { CACHE_TAGS } from "@/server/cache/catalog-cache";
import {
  resolveAndRevalidateSeoSurface,
  revalidateSeoSurface,
} from "@/server/cache/seo-revalidation";

import type * as CatalogCacheType from "@/server/cache/catalog-cache";

describe("Centralized automated SEO revalidation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    events.length = 0;
  });

  it("invalidates catalog and locality cache tags BEFORE revalidating sitemap and ISR hub paths", () => {
    const paths = revalidateSeoSurface({
      kitchenSlug: "maa-ki-rasoi",
      locality: { city: "New Delhi", slug: "dwarka" },
    });

    const expectedPaths = [
      "/sitemap.xml",
      "/",
      "/kitchens",
      "/tiffins",
      "/kitchens/maa-ki-rasoi",
      "/localities/new-delhi",
      "/localities/new-delhi/dwarka",
      "/tiffins/new-delhi",
      "/tiffins/new-delhi/dwarka",
    ];
    expect(paths).toEqual(expectedPaths);

    const lastTagIdx = Math.max(
      events.lastIndexOf(`tag:${CACHE_TAGS.activeLocalities}`),
      events.lastIndexOf(`tag:${CACHE_TAGS.publicKitchens}`),
      events.lastIndexOf(`tag:${CACHE_TAGS.publicSitemap}`),
      events.lastIndexOf(`tag:${CACHE_TAGS.kitchen("maa-ki-rasoi")}`)
    );
    const firstPathIdx = events.findIndex((entry) => entry.startsWith("path:"));
    expect(lastTagIdx).toBeGreaterThanOrEqual(0);
    expect(firstPathIdx).toBeGreaterThan(lastTagIdx);

    for (const expectedPath of expectedPaths) {
      expect(revalidatePathMock).toHaveBeenCalledWith(expectedPath);
    }
  });

  it("invalidates public kitchen tags and core discovery paths on kitchen-only changes", () => {
    const paths = revalidateSeoSurface({ kitchenSlug: "annapurna-rasoi" });

    expect(revalidateTagMock).toHaveBeenCalledWith(CACHE_TAGS.publicKitchens, "max");
    expect(revalidateTagMock).toHaveBeenCalledWith(CACHE_TAGS.publicSitemap, "max");
    expect(revalidateTagMock).toHaveBeenCalledWith(CACHE_TAGS.kitchen("annapurna-rasoi"), "max");
    expect(paths).toEqual([
      "/sitemap.xml",
      "/",
      "/kitchens",
      "/tiffins",
      "/kitchens/annapurna-rasoi",
    ]);
  });

  it("resolves missing kitchen slug & locality from cache in resolveAndRevalidateSeoSurface without throwing on failures", async () => {
    getCachedPublicKitchensMock.mockResolvedValueOnce([
      {
        id: "k-1",
        slug: "ghar-ka-swad",
        localityId: "loc-1",
      },
    ]);
    getCachedActiveLocalitiesMock.mockResolvedValueOnce([
      {
        id: "loc-1",
        slug: "indiranagar",
        city: "Bengaluru",
      },
    ]);

    const paths = await resolveAndRevalidateSeoSurface({ kitchenId: "k-1" });
    expect(paths).toContain("/kitchens/ghar-ka-swad");
    expect(paths).toContain("/localities/bengaluru/indiranagar");
    expect(paths).toContain("/tiffins/bengaluru/indiranagar");
    expect(paths).toContain("/sitemap.xml");

    getCachedPublicKitchensMock.mockRejectedValueOnce(new Error("Offline"));
    getCachedActiveLocalitiesMock.mockRejectedValueOnce(new Error("Offline"));
    const fallbackPaths = await resolveAndRevalidateSeoSurface({ kitchenId: "k-2" });
    expect(fallbackPaths).toEqual(["/sitemap.xml", "/", "/kitchens", "/tiffins"]);
  });

  it("wires toggleKitchenAcceptingOrdersAction through SEO surface revalidation", async () => {
    toggleChefAcceptingOrdersMock.mockResolvedValueOnce({
      id: "k-1",
      slug: "ghar-ka-swad",
      locality_id: "loc-1",
      is_accepting_orders: true,
    });
    getCachedActiveLocalitiesMock.mockResolvedValueOnce([
      {
        id: "loc-1",
        slug: "dwarka",
        city: "New Delhi",
      },
    ]);

    const result = await toggleKitchenAcceptingOrdersAction(true);
    expect(result.ok).toBe(true);
    expect(revalidatePathMock).toHaveBeenCalledWith("/sitemap.xml");
    expect(revalidatePathMock).toHaveBeenCalledWith("/kitchens/ghar-ka-swad");
    expect(revalidatePathMock).toHaveBeenCalledWith("/tiffins/new-delhi/dwarka");
    expect(revalidatePathMock).toHaveBeenCalledWith("/chef");
  });
});
