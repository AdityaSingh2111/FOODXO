// src/server/cache/catalog-cache.ts
// Cookie-free public catalog cache via Next.js unstable_cache with surgical revalidateTag busting.
import "server-only";

import { cache } from "react";

import { mapTiffinPlanRow } from "@/lib/domain/tiffin-plan";
import { slugSchema } from "@/lib/validation";
import { runCached, safeRevalidateTag } from "@/server/cache/cache-helpers";
import {
  batchLoadKitchenDiscoveryEnrichments,
  getKitchenBySlug,
  listActiveLocalities as listActiveLocalitiesRepo,
  listActiveTiffinPlansByKitchen,
  listApprovedKitchens,
  listPublishedSchedulesWithItemsByKitchen,
  listUpcomingPublishedScheduleCutoffs,
  listVisibleKitchenReviewsRepo,
  toPublicKitchenReviewView,
} from "@/server/data/repositories";
import { createPublicSupabaseClient } from "@/server/data/supabase/public";

import type { PublicKitchenReviewView } from "@/lib/domain/growth.types";
import type { CachedPublicKitchen } from "@/lib/domain/kitchen-discovery";
import type { TiffinPlanView } from "@/lib/domain/tiffin-plan";
import type { Tables } from "@/server/data/database.types";
import type {
  KitchenDiscoveryEnrichment,
  PublicKitchenRow,
  ScheduleWithItems,
} from "@/server/data/repositories";

export const CACHE_TAGS = {
  publicKitchens: "kitchens:public",
  kitchen: (slug: string): string => `kitchen:${slug}`,
  activeLocalities: "localities:active",
  publicSitemap: "sitemap:public",
} as const;

export interface CachedKitchenStorefront {
  readonly kitchen: PublicKitchenRow;
  readonly schedules: readonly ScheduleWithItems[];
  readonly tiffinPlans: readonly TiffinPlanView[];
  readonly recentReviews?: readonly PublicKitchenReviewView[] | undefined;
}

export interface CachedSitemapData {
  readonly kitchens: readonly { readonly slug: string; readonly updatedAt: string }[];
  readonly localities: readonly {
    readonly slug: string;
    readonly city: string;
    readonly updatedAt: string;
    readonly kitchenCount?: number;
    readonly tiffinKitchenCount?: number;
  }[];
}

/** Purges cached public kitchen listings, sitemap entries, and optional kitchen storefront tag. */
export function revalidatePublicKitchens(slug?: string): void {
  safeRevalidateTag(CACHE_TAGS.publicKitchens);
  safeRevalidateTag(CACHE_TAGS.publicSitemap);
  if (slug) safeRevalidateTag(CACHE_TAGS.kitchen(slug));
}

/** Purges active locality, public kitchen discovery, and sitemap cache entries cleanly. */
export function revalidateLocalitiesCache(): void {
  safeRevalidateTag(CACHE_TAGS.activeLocalities);
  safeRevalidateTag(CACHE_TAGS.publicKitchens);
  safeRevalidateTag(CACHE_TAGS.publicSitemap);
}

const loadCachedActiveLocalities = cache((): Promise<readonly Tables<"localities">[]> =>
  runCached(
    async () => {
      const db = createPublicSupabaseClient();
      return db ? listActiveLocalitiesRepo(db) : [];
    },
    ["active-localities"],
    { revalidate: 3600, tags: [CACHE_TAGS.activeLocalities, CACHE_TAGS.publicSitemap] }
  )
);

/** Reads active service localities via stateless public RLS client (`revalidate = 3600`), memoized per request. */
export async function getCachedActiveLocalities(): Promise<readonly Tables<"localities">[]> {
  return loadCachedActiveLocalities();
}

const loadCachedPublicKitchens = cache((): Promise<readonly CachedPublicKitchen[]> =>
  runCached(
    async () => {
      const db = createPublicSupabaseClient();
      if (!db) return [];

      const [kitchens, localities] = await Promise.all([
        listApprovedKitchens(db),
        listActiveLocalitiesRepo(db),
      ]);
      if (kitchens.length === 0) return [];

      const localityNameById = new Map(localities.map((loc) => [loc.id, loc.name] as const));
      const ids = kitchens.map((k) => k.id);
      const [cutoffs, enrichments] = await Promise.all([
        listUpcomingPublishedScheduleCutoffs(db, ids, new Date().toISOString()).catch(() => []),
        batchLoadKitchenDiscoveryEnrichments(db, ids, kitchens).catch(
          (): Map<string, KitchenDiscoveryEnrichment> => new Map()
        ),
      ]);

      const cutoffsByKitchen = new Map<string, typeof cutoffs>();
      for (const row of cutoffs) {
        const list = cutoffsByKitchen.get(row.kitchen_id) ?? [];
        list.push(row);
        cutoffsByKitchen.set(row.kitchen_id, list);
      }

      return kitchens.map((k) => {
        const kitchenCutoffs = cutoffsByKitchen.get(k.id) ?? [];
        const enrich = enrichments.get(k.id);
        const openSlots = [
          ...new Set([...kitchenCutoffs.map((c) => c.meal_slot), ...(enrich?.planSlots ?? [])]),
        ];
        return {
          id: k.id,
          slug: k.slug,
          displayName: k.display_name,
          description: k.description,
          localityId: k.locality_id,
          localityName: localityNameById.get(k.locality_id),
          isAcceptingOrders: k.is_accepting_orders,
          fssaiNumber: k.fssai_number,
          distanceKm: null,
          nextSlotLabel: kitchenCutoffs[0]?.meal_slot ?? null,
          nextCutoffAt: kitchenCutoffs[0]?.order_cutoff_at ?? null,
          openSlots,
          coverImageUrl: enrich?.coverImageUrl ?? k.cover_image_url ?? null,
          isPureVeg: Boolean(k.is_pure_veg) || Boolean(enrich?.isPureVeg),
          isVerifiedChef: Boolean(k.is_verified_chef) || Boolean(enrich?.isVerifiedChef),
          dietaryTypes: enrich?.dietaryTypes ?? [],
          hasTiffinPlans: enrich?.hasTiffinPlans ?? false,
          lowestPerMealPaise: enrich?.lowestPerMealPaise ?? null,
          weeklyMenuPreview: enrich?.weeklyMenuPreview ?? null,
          searchableDishes: enrich?.searchableDishes ?? [],
          avgRating: Number(k.avg_rating ?? 0),
          reviewCount: Number(k.review_count ?? 0),
          reliabilityScore: k.reliability_score != null ? Number(k.reliability_score) : null,
          latitude: k.latitude,
          longitude: k.longitude,
          deliveryRadiusKm: Number(k.delivery_radius_km),
          updatedAt: k.updated_at,
        };
      });
    },
    ["public-kitchens"],
    {
      revalidate: 300,
      tags: [CACHE_TAGS.publicKitchens, CACHE_TAGS.activeLocalities, CACHE_TAGS.publicSitemap],
    }
  )
);

/** Reads approved public kitchens with slot cutoffs, tiffin pricing, and dish search tags (`revalidate = 300`), memoized per request. */
export async function getCachedPublicKitchens(): Promise<readonly CachedPublicKitchen[]> {
  return loadCachedPublicKitchens();
}

const loadCachedKitchenStorefrontBySlug = cache(
  (validSlug: string, istDate: string): Promise<CachedKitchenStorefront | null> =>
    runCached(
      async () => {
        const db = createPublicSupabaseClient();
        if (!db) return null;

        const kitchen = await getKitchenBySlug(db, validSlug);
        if (!kitchen || kitchen.status !== "approved") return null;

        const [schedules, tiffinRows, rawReviews] = await Promise.all([
          listPublishedSchedulesWithItemsByKitchen(db, kitchen.id),
          listActiveTiffinPlansByKitchen(db, kitchen.id),
          Promise.resolve()
            .then(() => listVisibleKitchenReviewsRepo(db, kitchen.id, 12))
            .catch(() => []),
        ]);

        return {
          kitchen,
          schedules,
          tiffinPlans: tiffinRows.map(mapTiffinPlanRow),
          recentReviews: rawReviews.map(toPublicKitchenReviewView),
        };
      },
      ["kitchen-storefront", validSlug, istDate],
      {
        revalidate: 300,
        tags: [CACHE_TAGS.kitchen(validSlug), CACHE_TAGS.publicKitchens],
      }
    )
);

/** Reads an approved public kitchen, published schedules, and tiffin plans via stateless RLS (`revalidate = 300`), memoized per request. */
export async function getCachedKitchenStorefrontBySlug(
  slug: string,
  istDate: string
): Promise<CachedKitchenStorefront | null> {
  const validSlug = slugSchema.parse(slug);
  return loadCachedKitchenStorefrontBySlug(validSlug, istDate);
}

/** Reads cookie-free approved kitchen slugs and active localities for `/sitemap.xml` (`revalidate = 300`). */
export async function getCachedSitemapEntries(): Promise<CachedSitemapData> {
  return runCached(
    async () => {
      try {
        const db = createPublicSupabaseClient();
        if (!db) return { kitchens: [], localities: [] };

        const [kitchens, localities] = await Promise.all([
          listApprovedKitchens(db),
          listActiveLocalitiesRepo(db),
        ]);

        const enrichments =
          kitchens.length > 0
            ? await batchLoadKitchenDiscoveryEnrichments(
                db,
                kitchens.map((k) => k.id),
                kitchens
              )
            : null;

        const kitchenCountByLocality = new Map<string, number>();
        const tiffinCountByLocality = new Map<string, number>();
        for (const k of kitchens) {
          kitchenCountByLocality.set(
            k.locality_id,
            (kitchenCountByLocality.get(k.locality_id) ?? 0) + 1
          );
          if (enrichments?.get(k.id)?.hasTiffinPlans) {
            tiffinCountByLocality.set(
              k.locality_id,
              (tiffinCountByLocality.get(k.locality_id) ?? 0) + 1
            );
          }
        }

        return {
          kitchens: kitchens.map((k) => ({ slug: k.slug, updatedAt: k.updated_at })),
          localities: localities.map((l) => ({
            slug: l.slug,
            city: l.city,
            updatedAt: l.updated_at,
            kitchenCount: kitchenCountByLocality.get(l.id) ?? 0,
            tiffinKitchenCount: tiffinCountByLocality.get(l.id) ?? 0,
          })),
        };
      } catch {
        return { kitchens: [], localities: [] };
      }
    },
    ["sitemap-entries"],
    {
      revalidate: 300,
      tags: [CACHE_TAGS.publicSitemap, CACHE_TAGS.publicKitchens, CACHE_TAGS.activeLocalities],
    }
  );
}
