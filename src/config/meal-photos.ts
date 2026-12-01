// src/config/meal-photos.ts
// Authoritative local Indian homestyle meal photography catalog and deterministic photo URL resolvers.

export const CURATED_MEAL_PHOTOS = {
  vegThali: "/images/meals/veg-thali.jpg",
  rajmaChawal: "/images/meals/rajma-chawal.jpg",
  paneerLababdar: "/images/meals/paneer-lababdar.jpg",
  alooParatha: "/images/meals/aloo-paratha.jpg",
  dalTadkaRoti: "/images/meals/dal-tadka-roti.jpg",
  kitchenHeroPlatter: "/images/meals/kitchen-hero-platter.jpg",
} as const;

export const CURATED_DISH_PHOTO_CATALOG = [
  CURATED_MEAL_PHOTOS.vegThali,
  CURATED_MEAL_PHOTOS.rajmaChawal,
  CURATED_MEAL_PHOTOS.paneerLababdar,
  CURATED_MEAL_PHOTOS.alooParatha,
  CURATED_MEAL_PHOTOS.dalTadkaRoti,
] as const;

export const CURATED_KITCHEN_PHOTO_CATALOG = [
  CURATED_MEAL_PHOTOS.vegThali,
  CURATED_MEAL_PHOTOS.kitchenHeroPlatter,
  CURATED_MEAL_PHOTOS.paneerLababdar,
  CURATED_MEAL_PHOTOS.rajmaChawal,
  CURATED_MEAL_PHOTOS.dalTadkaRoti,
  CURATED_MEAL_PHOTOS.alooParatha,
] as const;

function hashSeedKey(value: string): number {
  let hash = 2_166_136_261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}

/**
 * Resolves a dish photo URL, prioritizing a chef-uploaded `photoUrl` when non-empty
 * and otherwise deterministically selecting a curated Indian homestyle meal image.
 */
export function resolveDishPhotoUrl(photoUrl: string | null | undefined, seedKey: string): string {
  const custom = photoUrl?.trim();
  if (custom) {
    return custom;
  }

  const normalized = seedKey.trim().toLowerCase();
  if (normalized.includes("rajma")) {
    return CURATED_MEAL_PHOTOS.rajmaChawal;
  }
  if (normalized.includes("paratha")) {
    return CURATED_MEAL_PHOTOS.alooParatha;
  }
  if (normalized.includes("paneer")) {
    return CURATED_MEAL_PHOTOS.paneerLababdar;
  }
  if (normalized.includes("dal") || normalized.includes("khichdi")) {
    return CURATED_MEAL_PHOTOS.dalTadkaRoti;
  }
  if (normalized.includes("thali")) {
    return CURATED_MEAL_PHOTOS.vegThali;
  }
  if (normalized.includes("breakfast")) {
    return CURATED_MEAL_PHOTOS.alooParatha;
  }
  if (normalized.includes("dinner")) {
    return CURATED_MEAL_PHOTOS.paneerLababdar;
  }

  const index = hashSeedKey(normalized) % CURATED_DISH_PHOTO_CATALOG.length;
  return CURATED_DISH_PHOTO_CATALOG[index] ?? CURATED_MEAL_PHOTOS.vegThali;
}

/**
 * Resolves a kitchen card cover URL, prioritizing a provided `photoUrl` when non-empty
 * and otherwise deterministically picking a curated homestyle kitchen photo by `slug`.
 */
export function resolveKitchenPhotoUrl(photoUrl: string | null | undefined, slug: string): string {
  const custom = photoUrl?.trim();
  if (custom) {
    return custom;
  }

  const normalized = slug.trim().toLowerCase();
  const index = hashSeedKey(normalized) % CURATED_KITCHEN_PHOTO_CATALOG.length;
  return CURATED_KITCHEN_PHOTO_CATALOG[index] ?? CURATED_MEAL_PHOTOS.kitchenHeroPlatter;
}
