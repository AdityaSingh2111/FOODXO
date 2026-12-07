// src/lib/seo/locality-enrichment.ts
// DB-first hyperlocal SEO signal aggregation merged with optional curated neighbourhood metadata.

import { brandConfig } from "@/config/brand";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { DiscoveryKitchenSummary } from "@/lib/domain/kitchen-discovery";
import type { TiffinMealSlot, TiffinServiceDays } from "@/lib/validation";

/** Optional curated hyperlocal metadata augmenting live database locality signals. */
export interface LocalityEnrichmentMeta {
  readonly slug: string;
  readonly landmarks: readonly string[];
  readonly metroStations: readonly string[];
  readonly lunchCutoffNote?: string;
  readonly dinnerCutoffNote?: string;
  readonly neighbourhoodNote: string;
}

/** Live Supabase-backed marketplace metrics aggregated per locality or city hub. */
export interface LocalityDbSignals {
  readonly kitchenCount: number;
  readonly tiffinKitchenCount: number;
  readonly pureVegCount: number;
  readonly verifiedChefCount: number;
  readonly pincodes: readonly string[];
  readonly lowestPerMealPaise: number | null;
  readonly highestPerMealPaise: number | null;
  readonly popularDishes: readonly string[];
  readonly availablePlanSlots: readonly TiffinMealSlot[];
  readonly serviceDayModes: readonly TiffinServiceDays[];
}

/** Merged hyperlocal SEO enrichment combining live DB metrics and optional neighbourhood notes. */
export interface LocalityMergedEnrichment {
  readonly signals: LocalityDbSignals;
  readonly meta: LocalityEnrichmentMeta | null;
  readonly priceRangeLabel: string | null;
  readonly pincodesSummary: string | null;
  readonly popularDishesSummary: string | null;
  readonly highlights: readonly string[];
}

/**
 * Optional slug-keyed neighbourhood metadata registry.
 * Newly onboarded Supabase localities fall back cleanly to live pincode, price, dish, and dietary metrics.
 */
export const LOCALITY_ENRICHMENT_REGISTRY: Readonly<Record<string, LocalityEnrichmentMeta>> = {};

/** Looks up optional curated neighbourhood metadata by normalised locality slug. */
export function getLocalityEnrichmentMeta(localitySlug: string): LocalityEnrichmentMeta | null {
  const normalized = localitySlug.trim().toLowerCase();
  if (!normalized) return null;
  return LOCALITY_ENRICHMENT_REGISTRY[normalized] ?? null;
}

/** Aggregates live discovery kitchen signals (prices, Pure Veg count, top dishes, tiffin slots) from DB cache. */
export function aggregateLocalityDbSignals(
  kitchens: readonly DiscoveryKitchenSummary[],
  pincodes: readonly string[] = []
): LocalityDbSignals {
  const tiffinKitchens = kitchens.filter((kitchen) => kitchen.hasTiffinPlans);
  const perMealPrices = tiffinKitchens
    .map((kitchen) => kitchen.lowestPerMealPaise)
    .filter((price): price is number => typeof price === "number" && price > 0);

  const lowestPerMealPaise = perMealPrices.length > 0 ? Math.min(...perMealPrices) : null;
  const highestPerMealPaise = perMealPrices.length > 0 ? Math.max(...perMealPrices) : null;

  const dishCounts = new Map<string, number>();
  const slotSet = new Set<TiffinMealSlot>();
  const serviceDaySet = new Set<TiffinServiceDays>();

  for (const kitchen of kitchens) {
    for (const dish of kitchen.searchableDishes ?? []) {
      const trimmed = dish.trim();
      if (!trimmed) continue;
      dishCounts.set(trimmed, (dishCounts.get(trimmed) ?? 0) + 1);
    }
    if (kitchen.hasTiffinPlans) {
      if (kitchen.weeklyMenuPreview) {
        slotSet.add(kitchen.weeklyMenuPreview.mealSlot);
        if (kitchen.weeklyMenuPreview.serviceDays) {
          serviceDaySet.add(kitchen.weeklyMenuPreview.serviceDays);
        }
      }
      for (const rawSlot of kitchen.openSlots ?? []) {
        if (rawSlot === "breakfast" || rawSlot === "lunch" || rawSlot === "dinner") {
          slotSet.add(rawSlot);
        }
      }
    }
  }

  const popularDishes = [...dishCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 6)
    .map(([dishName]) => dishName);

  const normalizedPincodes = [
    ...new Set(pincodes.map((pin) => pin.trim()).filter((pin) => pin.length > 0)),
  ];

  const slotOrder: readonly TiffinMealSlot[] = ["breakfast", "lunch", "dinner"];

  return {
    kitchenCount: kitchens.length,
    tiffinKitchenCount: tiffinKitchens.length,
    pureVegCount: kitchens.filter((kitchen) => kitchen.isPureVeg).length,
    verifiedChefCount: kitchens.filter((kitchen) => kitchen.isVerifiedChef).length,
    pincodes: normalizedPincodes,
    lowestPerMealPaise,
    highestPerMealPaise,
    popularDishes,
    availablePlanSlots: slotOrder.filter((slot) => slotSet.has(slot)),
    serviceDayModes: [...serviceDaySet],
  };
}

/** Formats an `en-IN` INR price range from live lowest and highest per-meal paise values. */
export function formatMealPriceRange(
  lowestPerMealPaise: number | null,
  highestPerMealPaise: number | null
): string | null {
  if (lowestPerMealPaise === null || lowestPerMealPaise <= 0) {
    return null;
  }
  const lowFormatted = formatInrFromPaise(lowestPerMealPaise);
  if (highestPerMealPaise === null || highestPerMealPaise <= lowestPerMealPaise) {
    return `Starting from ${lowFormatted}/meal`;
  }
  return `${lowFormatted}–${formatInrFromPaise(highestPerMealPaise)}/meal`;
}

/** Merges live Supabase locality metrics with optional curated neighbourhood highlights and clean fallbacks. */
export function buildLocalityEnrichmentProfile(options: {
  readonly localitySlug: string;
  readonly localityName: string;
  readonly cityName: string;
  readonly pincodes: readonly string[];
  readonly kitchens: readonly DiscoveryKitchenSummary[];
  readonly metaOverride?: LocalityEnrichmentMeta | null;
}): LocalityMergedEnrichment {
  const signals = aggregateLocalityDbSignals(options.kitchens, options.pincodes);
  const meta =
    options.metaOverride === undefined
      ? getLocalityEnrichmentMeta(options.localitySlug)
      : options.metaOverride;

  const priceRangeLabel = formatMealPriceRange(
    signals.lowestPerMealPaise,
    signals.highestPerMealPaise
  );

  const pincodesSummary =
    signals.pincodes.length > 0
      ? `Covers PIN ${signals.pincodes.slice(0, 4).join(", ")}${signals.pincodes.length > 4 ? ` (+${signals.pincodes.length - 4} more)` : ""}`
      : null;

  const popularDishesSummary =
    signals.popularDishes.length > 0
      ? `Popular dishes: ${signals.popularDishes.slice(0, 4).join(", ")}`
      : null;

  const highlights: string[] = [];
  if (pincodesSummary) {
    highlights.push(pincodesSummary);
  }
  if (priceRangeLabel) {
    highlights.push(priceRangeLabel);
  }
  if (signals.pureVegCount > 0) {
    highlights.push(
      `${signals.pureVegCount} Pure Veg ${signals.pureVegCount === 1 ? "kitchen" : "kitchens"}`
    );
  }
  if (meta && meta.landmarks.length > 0) {
    highlights.push(`Near ${meta.landmarks.slice(0, 3).join(", ")}`);
  }
  if (meta && meta.metroStations.length > 0) {
    highlights.push(`Metro access: ${meta.metroStations.slice(0, 2).join(", ")}`);
  }
  if (highlights.length === 0) {
    highlights.push(
      `FSSAI-registered ${brandConfig.name} home chefs in ${options.localityName}, ${options.cityName}`
    );
  }

  return {
    signals,
    meta,
    priceRangeLabel,
    pincodesSummary,
    popularDishesSummary,
    highlights,
  };
}
