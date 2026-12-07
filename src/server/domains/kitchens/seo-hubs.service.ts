// src/server/domains/kitchens/seo-hubs.service.ts
// Cookie-free ISR data loaders for programmatic /localities/* and /tiffins/* SEO hubs.
import "server-only";

import { filterAndSortDiscoveryKitchens } from "@/lib/domain/kitchen-discovery";
import { buildLocalityEnrichmentProfile } from "@/lib/seo/locality-enrichment";
import { slugifyCity } from "@/lib/seo/locality-seo-copy";
import { getCachedActiveLocalities, getCachedPublicKitchens } from "@/server/cache/catalog-cache";

import type { CachedPublicKitchen, DiscoveryKitchenSummary } from "@/lib/domain/kitchen-discovery";
import type { LocalityMergedEnrichment } from "@/lib/seo/locality-enrichment";
import type { Tables } from "@/server/data/database.types";

export interface HubLocalitySummary {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly city: string;
  readonly citySlug: string;
  readonly stateName: string;
  readonly pincodes: readonly string[];
}

export interface LocalityHubData {
  readonly locality: HubLocalitySummary;
  readonly headerLocalities: readonly {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
  }[];
  readonly kitchens: readonly DiscoveryKitchenSummary[];
  readonly pureVegCount: number;
  readonly tiffinKitchenCount: number;
  readonly enrichment: LocalityMergedEnrichment;
  readonly otherLocalities: readonly HubLocalitySummary[];
}

export interface TiffinHubData {
  readonly locality: HubLocalitySummary;
  readonly headerLocalities: readonly {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
  }[];
  readonly tiffinKitchens: readonly DiscoveryKitchenSummary[];
  readonly fallbackKitchens: readonly DiscoveryKitchenSummary[];
  readonly lowestPerMealPaise: number | null;
  readonly highestPerMealPaise: number | null;
  readonly enrichment: LocalityMergedEnrichment;
  readonly otherLocalities: readonly HubLocalitySummary[];
}

export interface CityHubData {
  readonly cityName: string;
  readonly citySlug: string;
  readonly stateName: string;
  readonly localities: readonly HubLocalitySummary[];
  readonly headerLocalities: readonly {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
  }[];
  readonly kitchens: readonly DiscoveryKitchenSummary[];
  readonly tiffinKitchens: readonly DiscoveryKitchenSummary[];
  readonly tiffinKitchenCount: number;
  readonly lowestPerMealPaise: number | null;
  readonly highestPerMealPaise: number | null;
  readonly enrichment: LocalityMergedEnrichment;
}

function toHubLocalitySummary(row: Tables<"localities">): HubLocalitySummary {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    city: row.city,
    citySlug: slugifyCity(row.city),
    stateName: row.state_name,
    pincodes: row.pincodes,
  };
}

function findMealPriceBounds(kitchens: readonly CachedPublicKitchen[]): {
  readonly lowestPerMealPaise: number | null;
  readonly highestPerMealPaise: number | null;
} {
  let lowestPerMealPaise: number | null = null;
  let highestPerMealPaise: number | null = null;
  for (const kitchen of kitchens) {
    if (kitchen.lowestPerMealPaise && kitchen.lowestPerMealPaise > 0) {
      if (lowestPerMealPaise === null || kitchen.lowestPerMealPaise < lowestPerMealPaise) {
        lowestPerMealPaise = kitchen.lowestPerMealPaise;
      }
      if (highestPerMealPaise === null || kitchen.lowestPerMealPaise > highestPerMealPaise) {
        highestPerMealPaise = kitchen.lowestPerMealPaise;
      }
    }
  }
  return { lowestPerMealPaise, highestPerMealPaise };
}

/** Lists `{ city, slug }` pairs for `generateStaticParams` with safe offline/build fallback. */
export async function getLocalityHubStaticParams(): Promise<
  readonly { readonly city: string; readonly slug: string }[]
> {
  try {
    const localities = await getCachedActiveLocalities();
    return localities.map((loc) => ({ city: slugifyCity(loc.city), slug: loc.slug }));
  } catch {
    return [];
  }
}

/** Lists `{ city, slug }` pairs for `/tiffins/[city]/[slug]` `generateStaticParams`. */
export async function getTiffinHubStaticParams(): Promise<
  readonly { readonly city: string; readonly slug: string }[]
> {
  return getLocalityHubStaticParams();
}

/** Resolves a legacy single-segment `/tiffins/[locality]` slug to its canonical `{ citySlug, localitySlug }`. */
export async function loadLegacyTiffinRedirectTarget(
  localitySlug: string
): Promise<{ readonly citySlug: string; readonly localitySlug: string } | null> {
  const normalizedSlug = localitySlug.trim().toLowerCase();
  if (!normalizedSlug) return null;
  const localities = await getCachedActiveLocalities().catch(() => []);
  const target = localities.find((loc) => loc.slug === normalizedSlug);
  if (!target) return null;
  return {
    citySlug: slugifyCity(target.city),
    localitySlug: target.slug,
  };
}

/** Loads cached approved kitchens inside a verified city+locality slug pair, or `null` for 404. */
export async function loadLocalityHubData(
  citySlug: string,
  localitySlug: string
): Promise<LocalityHubData | null> {
  const [localities, allKitchens] = await Promise.all([
    getCachedActiveLocalities().catch(() => []),
    getCachedPublicKitchens().catch(() => []),
  ]);

  const normalizedCity = citySlug.trim().toLowerCase();
  const normalizedSlug = localitySlug.trim().toLowerCase();
  const target = localities.find(
    (loc) => loc.slug === normalizedSlug && slugifyCity(loc.city) === normalizedCity
  );
  if (!target) return null;

  const localityKitchens = filterAndSortDiscoveryKitchens(
    allKitchens.filter((k) => k.localityId === target.id),
    { sortBy: "recommended" }
  );
  const pureVegCount = localityKitchens.filter((k) => k.isPureVeg).length;
  const tiffinKitchenCount = localityKitchens.filter((k) => k.hasTiffinPlans).length;
  const enrichment = buildLocalityEnrichmentProfile({
    localitySlug: target.slug,
    localityName: target.name,
    cityName: target.city,
    pincodes: target.pincodes,
    kitchens: localityKitchens,
  });

  return {
    locality: toHubLocalitySummary(target),
    headerLocalities: localities.map((l) => ({ id: l.id, slug: l.slug, name: l.name })),
    kitchens: localityKitchens,
    pureVegCount,
    tiffinKitchenCount,
    enrichment,
    otherLocalities: localities.filter((l) => l.id !== target.id).map(toHubLocalitySummary),
  };
}

/** Loads cached daily-tiffin kitchens inside a verified city+locality slug pair, or `null` for 404. */
export async function loadTiffinLocalityHubData(
  citySlug: string,
  localitySlug: string
): Promise<TiffinHubData | null> {
  const [localities, allKitchens] = await Promise.all([
    getCachedActiveLocalities().catch(() => []),
    getCachedPublicKitchens().catch(() => []),
  ]);

  const normalizedCity = citySlug.trim().toLowerCase();
  const normalizedSlug = localitySlug.trim().toLowerCase();
  const target = localities.find(
    (loc) => loc.slug === normalizedSlug && slugifyCity(loc.city) === normalizedCity
  );
  if (!target) return null;

  const rawInLocality = allKitchens.filter((k) => k.localityId === target.id);
  const tiffinRaw = rawInLocality.filter((k) => k.hasTiffinPlans);
  const tiffinKitchens = filterAndSortDiscoveryKitchens(tiffinRaw, { sortBy: "price_asc" });
  const fallbackKitchens =
    tiffinKitchens.length === 0
      ? filterAndSortDiscoveryKitchens(rawInLocality, { sortBy: "recommended" })
      : [];
  const { lowestPerMealPaise, highestPerMealPaise } = findMealPriceBounds(tiffinRaw);
  const enrichment = buildLocalityEnrichmentProfile({
    localitySlug: target.slug,
    localityName: target.name,
    cityName: target.city,
    pincodes: target.pincodes,
    kitchens: tiffinKitchens.length > 0 ? tiffinKitchens : fallbackKitchens,
  });

  return {
    locality: toHubLocalitySummary(target),
    headerLocalities: localities.map((l) => ({ id: l.id, slug: l.slug, name: l.name })),
    tiffinKitchens,
    fallbackKitchens,
    lowestPerMealPaise,
    highestPerMealPaise,
    enrichment,
    otherLocalities: localities.filter((l) => l.id !== target.id).map(toHubLocalitySummary),
  };
}

/** Lists unique `{ city }` params for `/localities/[city]` `generateStaticParams`. */
export async function getCityHubStaticParams(): Promise<readonly { readonly city: string }[]> {
  try {
    const localities = await getCachedActiveLocalities();
    const seen = new Set<string>();
    const params: { readonly city: string }[] = [];
    for (const loc of localities) {
      const citySlug = slugifyCity(loc.city);
      if (!seen.has(citySlug)) {
        seen.add(citySlug);
        params.push({ city: citySlug });
      }
    }
    return params;
  } catch {
    return [];
  }
}

/** Lists unique `{ city }` params for `/tiffins/[city]` `generateStaticParams`. */
export async function getCityTiffinsStaticParams(): Promise<readonly { readonly city: string }[]> {
  return getCityHubStaticParams();
}

/** Loads cached approved kitchens and neighbourhoods for an active city slug, or `null` for 404. */
export async function loadCityHubData(citySlug: string): Promise<CityHubData | null> {
  const [localities, allKitchens] = await Promise.all([
    getCachedActiveLocalities().catch(() => []),
    getCachedPublicKitchens().catch(() => []),
  ]);

  const normalizedCity = citySlug.trim().toLowerCase();
  const cityLocalities = localities.filter((loc) => slugifyCity(loc.city) === normalizedCity);
  const firstLocality = cityLocalities[0];
  if (!firstLocality) return null;

  const cityLocalityIds = new Set(cityLocalities.map((loc) => loc.id));
  const rawCityKitchens = allKitchens.filter((k) => cityLocalityIds.has(k.localityId));
  const kitchens = filterAndSortDiscoveryKitchens(rawCityKitchens, { sortBy: "recommended" });
  const tiffinRaw = rawCityKitchens.filter((k) => k.hasTiffinPlans);
  const tiffinKitchens = filterAndSortDiscoveryKitchens(tiffinRaw, { sortBy: "price_asc" });
  const { lowestPerMealPaise, highestPerMealPaise } = findMealPriceBounds(tiffinRaw);
  const enrichment = buildLocalityEnrichmentProfile({
    localitySlug: normalizedCity,
    localityName: firstLocality.city,
    cityName: firstLocality.city,
    pincodes: cityLocalities.flatMap((loc) => loc.pincodes),
    kitchens,
    metaOverride: null,
  });

  return {
    cityName: firstLocality.city,
    citySlug: normalizedCity,
    stateName: firstLocality.state_name,
    localities: cityLocalities.map(toHubLocalitySummary),
    headerLocalities: localities.map((l) => ({ id: l.id, slug: l.slug, name: l.name })),
    kitchens,
    tiffinKitchens,
    tiffinKitchenCount: tiffinRaw.length,
    lowestPerMealPaise,
    highestPerMealPaise,
    enrichment,
  };
}

/** Loads cached daily-tiffin hub data for an active city slug, or `null` when city is absent. */
export async function loadCityTiffinsHubData(citySlug: string): Promise<CityHubData | null> {
  return loadCityHubData(citySlug);
}
