// src/server/cache/seo-revalidation.ts
// Centralized SEO cache-tag and ISR path revalidation across sitemap, city/locality hubs, and storefronts.
import "server-only";

import { routes } from "@/config/routes";
import { slugifyCity } from "@/lib/seo/locality-seo-copy";
import { safeRevalidatePath, safeRevalidateTag } from "@/server/cache/cache-helpers";
import {
  CACHE_TAGS,
  getCachedActiveLocalities,
  getCachedPublicKitchens,
  revalidateLocalitiesCache,
  revalidatePublicKitchens,
} from "@/server/cache/catalog-cache";

export interface SeoLocalityTarget {
  readonly city: string;
  readonly slug: string;
}

export interface RevalidateSeoSurfaceInput {
  readonly kitchenSlug?: string | null | undefined;
  readonly locality?: SeoLocalityTarget | null | undefined;
  readonly localityScope?: boolean | undefined;
}

export interface ResolveAndRevalidateSeoInput {
  readonly kitchenId?: string | null | undefined;
  readonly kitchenSlug?: string | null | undefined;
  readonly localityId?: string | null | undefined;
  readonly locality?: SeoLocalityTarget | null | undefined;
  readonly localityScope?: boolean | undefined;
}

/**
 * Invalidates public catalog/locality cache tags FIRST, then triggers ISR `revalidatePath`
 * across `/sitemap.xml`, `/`, `/kitchens`, `/tiffins`, and affected kitchen, city, and locality hubs.
 */
export function revalidateSeoSurface(input: RevalidateSeoSurfaceInput = {}): string[] {
  const trimmedKitchenSlug = input.kitchenSlug?.trim() || undefined;
  const localitySlug = input.locality?.slug.trim() || undefined;
  const localityCity = input.locality?.city.trim() || undefined;
  const hasLocalityTarget = Boolean(localitySlug && localityCity);

  // Purge underlying data cache tags before path regeneration so ISR re-fetches fresh DB state.
  if (hasLocalityTarget || input.localityScope) {
    revalidateLocalitiesCache();
    if (trimmedKitchenSlug) {
      safeRevalidateTag(CACHE_TAGS.kitchen(trimmedKitchenSlug));
    }
  } else {
    revalidatePublicKitchens(trimmedKitchenSlug);
  }

  const paths = new Set<string>([
    routes.public.sitemap,
    routes.public.home,
    routes.public.kitchens,
    routes.public.tiffins,
  ]);

  if (trimmedKitchenSlug) {
    paths.add(routes.public.kitchen(trimmedKitchenSlug));
  }

  if (localitySlug && localityCity) {
    const citySlug = slugifyCity(localityCity);
    paths.add(routes.public.localityCity(citySlug));
    paths.add(routes.public.locality(citySlug, localitySlug));
    paths.add(routes.public.tiffinCity(citySlug));
    paths.add(routes.public.tiffinLocality(citySlug, localitySlug));
  }

  const orderedPaths = [...paths];
  for (const path of orderedPaths) {
    safeRevalidatePath(path);
  }
  return orderedPaths;
}

/**
 * Best-effort resolution of missing kitchen slug or locality hub metadata from warm catalog cache
 * prior to calling `revalidateSeoSurface`; never fails the calling mutation on cache/env absence.
 */
export async function resolveAndRevalidateSeoSurface(
  input: ResolveAndRevalidateSeoInput
): Promise<string[]> {
  let kitchenSlug = input.kitchenSlug?.trim() || undefined;
  let localityId = input.localityId?.trim() || undefined;
  let locality = input.locality ?? null;

  try {
    const needKitchenLookup = Boolean(
      input.kitchenId && (!kitchenSlug || (!locality && !localityId))
    );
    const needLocalityLookup = !locality && Boolean(localityId || input.kitchenId);

    const [cachedKitchens, cachedLocalities] = await Promise.all([
      needKitchenLookup ? getCachedPublicKitchens().catch(() => []) : Promise.resolve([]),
      needLocalityLookup ? getCachedActiveLocalities().catch(() => []) : Promise.resolve([]),
    ]);

    if (input.kitchenId && cachedKitchens.length > 0) {
      const matchedKitchen = cachedKitchens.find((k) => k.id === input.kitchenId);
      if (matchedKitchen) {
        kitchenSlug = kitchenSlug ?? matchedKitchen.slug;
        localityId = localityId ?? matchedKitchen.localityId;
      }
    }

    if (!locality && localityId && cachedLocalities.length > 0) {
      const matchedLocality = cachedLocalities.find((loc) => loc.id === localityId);
      if (matchedLocality) {
        locality = { city: matchedLocality.city, slug: matchedLocality.slug };
      }
    }
  } catch {
    // Non-blocking: still invalidate core discovery/sitemap paths even if lookup fails.
  }

  return revalidateSeoSurface({
    kitchenSlug,
    locality,
    localityScope: input.localityScope,
  });
}
