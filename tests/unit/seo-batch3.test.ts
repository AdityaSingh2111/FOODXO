// tests/unit/seo-batch3.test.ts
// Verifies DB-first locality SEO enrichment, 0-supply hub noindex rules, 4-level breadcrumbs,
// /tiffins/[city] legacy redirects, HomePage link graph + ItemList gating, and visible /kitchens H1.

import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  cookiesMock,
  getCachedActiveLocalitiesMock,
  getCachedPublicKitchensMock,
  permanentRedirectMock,
  notFoundMock,
} = vi.hoisted(() => ({
  cookiesMock: vi.fn(),
  getCachedActiveLocalitiesMock: vi.fn(),
  getCachedPublicKitchensMock: vi.fn(),
  permanentRedirectMock: vi.fn((url: string): never => {
    throw new Error(`NEXT_PERMANENT_REDIRECT:${url}`);
  }),
  notFoundMock: vi.fn((): never => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: cookiesMock }));
vi.mock("next/navigation", () => ({
  notFound: notFoundMock,
  permanentRedirect: permanentRedirectMock,
  usePathname: () => "/kitchens",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/features/navigation/with-marketplace-shell", () => ({
  AuthenticatedMarketplaceShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/features/navigation/marketplace-shell", () => ({
  MarketplaceShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/server/cache/catalog-cache", () => ({
  getCachedActiveLocalities: getCachedActiveLocalitiesMock,
  getCachedPublicKitchens: getCachedPublicKitchensMock,
}));
vi.mock("@/server/domains/orders/reorder.service", () => ({
  getLatestReorderBannerForOptionalUser: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/server/domains/engagement/favorites.service", () => ({
  listOptionalUserFavoriteKitchenIds: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/server/domains/location/location.service", () => ({
  hasUserRequestedLocationWaitlist: vi.fn().mockResolvedValue(false),
}));
vi.mock("@/server/domains/location/request-location", () => ({
  resolveDiscoveryLocation: vi.fn().mockResolvedValue(null),
}));

import KitchensDirectoryPage from "@/app/kitchens/page";
import LocalityHubPage, {
  generateMetadata as generateLocalityMetadata,
} from "@/app/localities/[city]/[slug]/page";
import LocalitiesDirectoryPage, {
  generateMetadata as generateLocalitiesDirectoryMetadata,
} from "@/app/localities/page";
import HomePage from "@/app/page";
import TiffinLocalityHubPage, {
  generateMetadata as generateTiffinLocalityMetadata,
} from "@/app/tiffins/[city]/[slug]/page";
import CityTiffinsHubPage, {
  generateMetadata as generateCityTiffinsMetadata,
} from "@/app/tiffins/[city]/page";
import { buildLocalityEnrichmentProfile } from "@/lib/seo/locality-enrichment";
import { loadTiffinLocalityHubData } from "@/server/domains/kitchens/seo-hubs.service";

import {
  STREAMING_SAMPLE_KITCHEN,
  STREAMING_SAMPLE_LOCALITY,
} from "./helpers/streaming-ssr-fixtures";

import type { DiscoveryKitchenSummary } from "@/lib/domain/kitchen-discovery";
import type { ReactElement, ReactNode } from "react";

function makeSampleDiscoveryKitchen(
  overrides: Partial<DiscoveryKitchenSummary> = {}
): DiscoveryKitchenSummary {
  return {
    id: STREAMING_SAMPLE_KITCHEN.id,
    slug: STREAMING_SAMPLE_KITCHEN.slug,
    displayName: STREAMING_SAMPLE_KITCHEN.displayName,
    description: STREAMING_SAMPLE_KITCHEN.description,
    localityId: STREAMING_SAMPLE_KITCHEN.localityId,
    localityName: STREAMING_SAMPLE_KITCHEN.localityName,
    isAcceptingOrders: STREAMING_SAMPLE_KITCHEN.isAcceptingOrders,
    fssaiNumber: STREAMING_SAMPLE_KITCHEN.fssaiNumber,
    distanceKm: STREAMING_SAMPLE_KITCHEN.distanceKm,
    nextSlotLabel: STREAMING_SAMPLE_KITCHEN.nextSlotLabel,
    nextCutoffAt: STREAMING_SAMPLE_KITCHEN.nextCutoffAt,
    openSlots: ["lunch"],
    coverImageUrl: STREAMING_SAMPLE_KITCHEN.coverImageUrl,
    isPureVeg: STREAMING_SAMPLE_KITCHEN.isPureVeg,
    isVerifiedChef: STREAMING_SAMPLE_KITCHEN.isVerifiedChef,
    dietaryTypes: ["veg"],
    hasTiffinPlans: false,
    lowestPerMealPaise: STREAMING_SAMPLE_KITCHEN.lowestPerMealPaise,
    weeklyMenuPreview: null,
    searchableDishes: ["Dal Tadka"],
    avgRating: STREAMING_SAMPLE_KITCHEN.avgRating,
    reviewCount: STREAMING_SAMPLE_KITCHEN.reviewCount,
    reliabilityScore: STREAMING_SAMPLE_KITCHEN.reliabilityScore,
    ...overrides,
  };
}

async function streamToString(element: ReactElement): Promise<string> {
  const stream = await renderToReadableStream(element);
  await stream.allReady;
  const reader = stream.getReader() as {
    read: () => Promise<{ readonly done: boolean; readonly value?: Uint8Array }>;
  };
  const decoder = new TextDecoder();
  let html = "";
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    if (chunk.value instanceof Uint8Array) {
      html += decoder.decode(chunk.value, { stream: true });
    }
  }
  return html;
}

describe("Batch SEO-3 hyperlocal enrichment, indexing parity, and tiffin route consolidation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cookiesMock.mockResolvedValue({
      get: () => undefined,
      getAll: () => [],
    });
    getCachedActiveLocalitiesMock.mockResolvedValue([STREAMING_SAMPLE_LOCALITY]);
  });

  it("merges live DB pincodes, meal price bounds, Pure Veg counts, and dishes with optional overrides", () => {
    const profile = buildLocalityEnrichmentProfile({
      localitySlug: "dwarka",
      localityName: "Dwarka",
      cityName: "New Delhi",
      pincodes: ["110075", "110077", "110075"],
      kitchens: [
        makeSampleDiscoveryKitchen({
          hasTiffinPlans: true,
          lowestPerMealPaise: 12000,
          isPureVeg: true,
          searchableDishes: ["Rajma Chawal", "Dal Tadka"],
          openSlots: ["lunch"],
        }),
        makeSampleDiscoveryKitchen({
          id: "kitchen-2",
          slug: "ghar-swad",
          displayName: "Ghar Swad",
          hasTiffinPlans: true,
          lowestPerMealPaise: 15500,
          isPureVeg: false,
          searchableDishes: ["Dal Tadka", "Kadhi Pakora"],
          openSlots: ["lunch", "dinner"],
        }),
      ],
      metaOverride: {
        slug: "dwarka",
        landmarks: ["Dwarka Sector 12 Market"],
        metroStations: ["Dwarka Sector 12 Metro"],
        neighbourhoodNote: "Covers Sectors 6 to 14.",
      },
    });

    expect(profile.signals.pincodes).toEqual(["110075", "110077"]);
    expect(profile.signals.pureVegCount).toBe(1);
    expect(profile.signals.lowestPerMealPaise).toBe(12000);
    expect(profile.signals.highestPerMealPaise).toBe(15500);
    expect(profile.priceRangeLabel).toBe("₹120–₹155/meal");
    expect(profile.signals.popularDishes[0]).toBe("Dal Tadka");
    expect(profile.signals.availablePlanSlots).toEqual(["lunch", "dinner"]);
    expect(profile.highlights.some((h) => h.includes("110075, 110077"))).toBe(true);
    expect(profile.highlights.some((h) => h.includes("Dwarka Sector 12 Market"))).toBe(true);

    const fallbackProfile = buildLocalityEnrichmentProfile({
      localitySlug: "brand-new-area",
      localityName: "Brand New Area",
      cityName: "Pune",
      pincodes: [],
      kitchens: [],
    });
    expect(fallbackProfile.meta).toBeNull();
    expect(fallbackProfile.highlights.length).toBeGreaterThan(0);
  });

  it("sets noindex, follow on 0-kitchen /localities/[city]/[slug] and indexable canonical on 1+ kitchen hubs", async () => {
    getCachedPublicKitchensMock.mockResolvedValueOnce([]);
    const emptyMeta = await generateLocalityMetadata({
      params: Promise.resolve({ city: "new-delhi", slug: "dwarka" }),
    });
    expect(emptyMeta.robots).toMatchObject({ index: false, follow: true });

    getCachedPublicKitchensMock.mockResolvedValueOnce([STREAMING_SAMPLE_KITCHEN]);
    const activeMeta = await generateLocalityMetadata({
      params: Promise.resolve({ city: "new-delhi", slug: "dwarka" }),
    });
    expect(activeMeta.robots).toBeUndefined();
    expect(activeMeta.alternates?.canonical).toBe("https://foodxo.in/localities/new-delhi/dwarka");

    getCachedPublicKitchensMock.mockResolvedValueOnce([STREAMING_SAMPLE_KITCHEN]);
    const htmlSingle = await streamToString(
      await LocalityHubPage({ params: Promise.resolve({ city: "new-delhi", slug: "dwarka" }) })
    );
    expect(htmlSingle).toContain('"@type":"BreadcrumbList"');
    expect(htmlSingle).toContain('"name":"New Delhi"');
    expect(htmlSingle).not.toContain('"@type":"ItemList"');
  });

  it("enforces noindex, follow on 0-tiffin /tiffins/[city]/[slug] even when fallback kitchens exist", async () => {
    getCachedPublicKitchensMock.mockResolvedValueOnce([
      { ...STREAMING_SAMPLE_KITCHEN, hasTiffinPlans: false },
    ]);
    const zeroTiffinMeta = await generateTiffinLocalityMetadata({
      params: Promise.resolve({ city: "new-delhi", slug: "dwarka" }),
    });
    expect(zeroTiffinMeta.robots).toMatchObject({ index: false, follow: true });

    getCachedPublicKitchensMock.mockResolvedValueOnce([
      { ...STREAMING_SAMPLE_KITCHEN, hasTiffinPlans: true, lowestPerMealPaise: 11900 },
    ]);
    const activeTiffinMeta = await generateTiffinLocalityMetadata({
      params: Promise.resolve({ city: "new-delhi", slug: "dwarka" }),
    });
    expect(activeTiffinMeta.robots).toBeUndefined();
    expect(activeTiffinMeta.alternates?.canonical).toBe(
      "https://foodxo.in/tiffins/new-delhi/dwarka"
    );

    getCachedPublicKitchensMock.mockResolvedValueOnce([
      { ...STREAMING_SAMPLE_KITCHEN, hasTiffinPlans: true, lowestPerMealPaise: 11900 },
    ]);
    const hubHtml = await streamToString(
      await TiffinLocalityHubPage({
        params: Promise.resolve({ city: "new-delhi", slug: "dwarka" }),
      })
    );
    expect(hubHtml).toContain("Tiffin Schedule &amp; Plan Options");
    expect(hubHtml).toContain("Dwarka");
    expect(hubHtml).toContain('"@type":"BreadcrumbList"');

    getCachedPublicKitchensMock.mockResolvedValueOnce([]);
    expect(await loadTiffinLocalityHubData("bengaluru", "dwarka")).toBeNull();
  });

  it("serves City Tiffins ISR hub for active city, permanently redirects legacy /tiffins/[locality], and 404s unknown slugs", async () => {
    getCachedPublicKitchensMock.mockResolvedValueOnce([
      { ...STREAMING_SAMPLE_KITCHEN, hasTiffinPlans: true, lowestPerMealPaise: 11900 },
    ]);
    const cityMeta = await generateCityTiffinsMetadata({
      params: Promise.resolve({ city: "new-delhi" }),
    });
    expect(cityMeta.robots).toBeUndefined();
    expect(cityMeta.alternates?.canonical).toBe("https://foodxo.in/tiffins/new-delhi");

    getCachedPublicKitchensMock.mockResolvedValueOnce([]);
    const emptyCityMeta = await generateCityTiffinsMetadata({
      params: Promise.resolve({ city: "new-delhi" }),
    });
    expect(emptyCityMeta.robots).toMatchObject({ index: false, follow: true });

    getCachedPublicKitchensMock.mockResolvedValueOnce([]);
    await expect(
      CityTiffinsHubPage({ params: Promise.resolve({ city: "dwarka" }) })
    ).rejects.toThrow("NEXT_PERMANENT_REDIRECT:/tiffins/new-delhi/dwarka");

    getCachedPublicKitchensMock.mockResolvedValueOnce([]);
    await expect(
      CityTiffinsHubPage({ params: Promise.resolve({ city: "unknown-city" }) })
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("renders LocalitySeoLinksStrip, semantic band, ItemList gating on HomePage, and visible H1 on /kitchens", async () => {
    getCachedPublicKitchensMock.mockResolvedValueOnce([
      STREAMING_SAMPLE_KITCHEN,
      {
        ...STREAMING_SAMPLE_KITCHEN,
        id: "kitchen-2",
        slug: "maa-ki-rasoi",
        displayName: "Maa Ki Rasoi",
      },
    ]);
    const homeTwoHtml = await streamToString(await HomePage());
    expect(homeTwoHtml).toContain('href="/localities/new-delhi"');
    expect(homeTwoHtml).toContain('href="/localities/new-delhi/dwarka"');
    expect(homeTwoHtml).toContain('href="/tiffins/new-delhi/dwarka"');
    expect(homeTwoHtml).toContain("Fresh Home-Cooked Meals &amp; Daily Tiffins Nearby");
    expect(homeTwoHtml).toContain('"@type":"ItemList"');

    getCachedPublicKitchensMock.mockResolvedValueOnce([STREAMING_SAMPLE_KITCHEN]);
    const homeOneHtml = await streamToString(await HomePage());
    expect(homeOneHtml).not.toContain('"@type":"ItemList"');

    getCachedPublicKitchensMock.mockResolvedValueOnce([STREAMING_SAMPLE_KITCHEN]);
    const kitchensHtml = await streamToString(
      await KitchensDirectoryPage({ searchParams: Promise.resolve({}) })
    );
    expect(kitchensHtml).toContain(">Home Kitchens</h1>");
    expect(kitchensHtml).not.toContain('class="sr-only">Home Kitchens</h1>');
    expect(kitchensHtml).toContain('href="/localities/new-delhi/dwarka"');
    expect(kitchensHtml).toContain('href="/tiffins/new-delhi/dwarka"');
  });

  it("gates /localities with noindex-follow when empty, avoids cookies(), and gates ItemList at >= 2", async () => {
    cookiesMock.mockClear();
    getCachedActiveLocalitiesMock.mockResolvedValueOnce([]);
    const emptyMeta = await generateLocalitiesDirectoryMetadata();
    expect(emptyMeta.robots).toMatchObject({ index: false, follow: true });
    expect(emptyMeta.alternates?.canonical).toBe("https://foodxo.in/localities");

    getCachedActiveLocalitiesMock.mockResolvedValueOnce([STREAMING_SAMPLE_LOCALITY]);
    const seededMeta = await generateLocalitiesDirectoryMetadata();
    expect(seededMeta.robots).toBeUndefined();

    getCachedActiveLocalitiesMock.mockResolvedValueOnce([STREAMING_SAMPLE_LOCALITY]);
    getCachedPublicKitchensMock.mockResolvedValueOnce([STREAMING_SAMPLE_KITCHEN]);
    const oneLocHtml = await streamToString(await LocalitiesDirectoryPage());
    expect(oneLocHtml).toContain("Active Service Areas &amp; Neighbourhoods");
    expect(oneLocHtml).not.toContain('"@type":"ItemList"');
    expect(cookiesMock).not.toHaveBeenCalled();

    getCachedActiveLocalitiesMock.mockResolvedValueOnce([
      STREAMING_SAMPLE_LOCALITY,
      { ...STREAMING_SAMPLE_LOCALITY, id: "loc-2", slug: "rohini", name: "Rohini" },
    ]);
    getCachedPublicKitchensMock.mockResolvedValueOnce([STREAMING_SAMPLE_KITCHEN]);
    const twoLocHtml = await streamToString(await LocalitiesDirectoryPage());
    expect(twoLocHtml).toContain('"@type":"ItemList"');
    expect(twoLocHtml).toContain('href="/localities/new-delhi/rohini"');
    expect(cookiesMock).not.toHaveBeenCalled();
  });
});
