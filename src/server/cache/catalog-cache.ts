// src/server/cache/catalog-cache.ts
// Cookie-free public catalog cache via Next.js unstable_cache with surgical revalidateTag busting.
import "server-only";

import * as nextCache from "next/cache";

import { mapTiffinPlanRow } from "@/lib/domain/tiffin-plan";
import { slugSchema } from "@/lib/validation";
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
import type { KitchenDiscoveryEnrichment, ScheduleWithItems } from "@/server/data/repositories";

export const CACHE_TAGS = {
  publicKitchens: "kitchens:public",
  kitchen: (slug: string): string => `kitchen:${slug}`,
  activeLocalities: "localities:active",
  publicSitemap: "sitemap:public",
} as const;

export interface CachedKitchenStorefront {
  readonly kitchen: Tables<"kitchens">;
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
  }[];
}

async function runCached<T>(
  fn: () => Promise<T>,
  keyParts: string[],
  options: { readonly revalidate: number; readonly tags: string[] }
): Promise<T> {
  if (typeof nextCache.unstable_cache !== "function") {
    return fn();
  }
  try {
    const cached = nextCache.unstable_cache(fn, keyParts, options);
    return await cached();
  } catch (err: unknown) {
    // Graceful direct fallback when invoked inside unit tests lacking Next.js incrementalCache.
    if (err instanceof Error && err.message.includes("incrementalCache missing")) {
      return fn();
    }
    throw err;
  }
}

function safeRevalidateTag(tag: string): void {
  try {
    if (typeof nextCache.revalidateTag === "function") nextCache.revalidateTag(tag, "max");
  } catch {
    // No-op in unit tests outside Next.js request lifecycle.
  }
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

/** Reads active service localities via stateless public RLS client (`revalidate = 3600`). */
export async function getCachedActiveLocalities(): Promise<readonly Tables<"localities">[]> {
  return runCached(
    async () => {
      const db = createPublicSupabaseClient();
      return db ? listActiveLocalitiesRepo(db) : [];
    },
    ["active-localities"],
    { revalidate: 3600, tags: [CACHE_TAGS.activeLocalities, CACHE_TAGS.publicSitemap] }
  );
}

/** Reads approved public kitchens with slot cutoffs, tiffin pricing, and dish search tags (`revalidate = 300`). */
export async function getCachedPublicKitchens(): Promise<readonly CachedPublicKitchen[]> {
  return runCached(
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
        batchLoadKitchenDiscoveryEnrichments(db, ids).catch(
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
  );
}

/** Reads an approved public kitchen, published schedules, and tiffin plans via stateless RLS (`revalidate = 300`). */
export async function getCachedKitchenStorefrontBySlug(
  slug: string,
  istDate: string
): Promise<CachedKitchenStorefront | null> {
  const validSlug = slugSchema.parse(slug);
  return runCached(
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
  );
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

        return {
          kitchens: kitchens.map((k) => ({ slug: k.slug, updatedAt: k.updated_at })),
          localities: localities.map((l) => ({
            slug: l.slug,
            city: l.city,
            updatedAt: l.updated_at,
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
