// src/config/meal-photos.ts
// Authoritative local and Unsplash culinary photography catalog and deterministic URL resolvers.

export const CURATED_LOCAL_MEAL_PHOTOS = {
  vegThali: "/images/meals/veg-thali.jpg",
  rajmaChawal: "/images/meals/rajma-chawal.jpg",
  paneerLababdar: "/images/meals/paneer-lababdar.jpg",
  alooParatha: "/images/meals/aloo-paratha.jpg",
  dalTadkaRoti: "/images/meals/dal-tadka-roti.jpg",
  kitchenHeroPlatter: "/images/meals/kitchen-hero-platter.jpg",
} as const;

export const CURATED_MEAL_PHOTOS = {
  ...CURATED_LOCAL_MEAL_PHOTOS,
  homestyleThali:
    "https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=900&q=80",
  tiffinBoxSpread:
    "https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=900&q=80",
  butterPaneerMasala:
    "https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=900&q=80",
  garlicNaanCurry:
    "https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=900&q=80",
  masalaCurriesSkillet:
    "https://images.unsplash.com/photo-1596797038530-2c107229654b?auto=format&fit=crop&w=900&q=80",
  tandooriPlatter:
    "https://images.unsplash.com/photo-1617692855027-33b14f061079?auto=format&fit=crop&w=900&q=80",
  vegBiryaniHandi:
    "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=900&q=80",
  dumBiryaniRaita:
    "https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=900&q=80",
  masalaDosa:
    "https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=900&q=80",
  idliSambar:
    "https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=900&q=80",
  southIndianTiffin:
    "https://images.unsplash.com/photo-1741376509047-66dae5df90f9?auto=format&fit=crop&w=900&q=80",
  pavBhajiTiffin:
    "https://images.unsplash.com/photo-1626132647523-66f5bf380027?auto=format&fit=crop&w=900&q=80",
  samosaPlatter:
    "https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=80",
  gulabJamunDessert:
    "https://images.unsplash.com/photo-1666190092159-3171cf0fbb12?auto=format&fit=crop&w=900&q=80",
} as const;

export const CURATED_DISH_PHOTO_CATALOG = [
  CURATED_MEAL_PHOTOS.vegThali,
  CURATED_MEAL_PHOTOS.rajmaChawal,
  CURATED_MEAL_PHOTOS.paneerLababdar,
  CURATED_MEAL_PHOTOS.alooParatha,
  CURATED_MEAL_PHOTOS.dalTadkaRoti,
  CURATED_MEAL_PHOTOS.homestyleThali,
  CURATED_MEAL_PHOTOS.tiffinBoxSpread,
  CURATED_MEAL_PHOTOS.butterPaneerMasala,
  CURATED_MEAL_PHOTOS.garlicNaanCurry,
  CURATED_MEAL_PHOTOS.masalaCurriesSkillet,
  CURATED_MEAL_PHOTOS.tandooriPlatter,
  CURATED_MEAL_PHOTOS.vegBiryaniHandi,
  CURATED_MEAL_PHOTOS.dumBiryaniRaita,
  CURATED_MEAL_PHOTOS.masalaDosa,
  CURATED_MEAL_PHOTOS.idliSambar,
  CURATED_MEAL_PHOTOS.southIndianTiffin,
  CURATED_MEAL_PHOTOS.pavBhajiTiffin,
  CURATED_MEAL_PHOTOS.samosaPlatter,
  CURATED_MEAL_PHOTOS.gulabJamunDessert,
] as const;

const LOCAL_KITCHEN_PHOTO_CATALOG = [
  CURATED_LOCAL_MEAL_PHOTOS.vegThali,
  CURATED_LOCAL_MEAL_PHOTOS.kitchenHeroPlatter,
  CURATED_LOCAL_MEAL_PHOTOS.paneerLababdar,
  CURATED_LOCAL_MEAL_PHOTOS.rajmaChawal,
  CURATED_LOCAL_MEAL_PHOTOS.dalTadkaRoti,
  CURATED_LOCAL_MEAL_PHOTOS.alooParatha,
] as const;

export const CURATED_KITCHEN_PHOTO_CATALOG = [
  ...LOCAL_KITCHEN_PHOTO_CATALOG,
  CURATED_MEAL_PHOTOS.homestyleThali,
  CURATED_MEAL_PHOTOS.tiffinBoxSpread,
  CURATED_MEAL_PHOTOS.butterPaneerMasala,
  CURATED_MEAL_PHOTOS.southIndianTiffin,
  CURATED_MEAL_PHOTOS.masalaDosa,
  CURATED_MEAL_PHOTOS.dumBiryaniRaita,
  CURATED_MEAL_PHOTOS.masalaCurriesSkillet,
  CURATED_MEAL_PHOTOS.garlicNaanCurry,
] as const;

const DISH_KEYWORD_ROUTES: readonly (readonly [readonly string[], string])[] = [
  [
    ["gulab", "jamun", "kheer", "halwa", "rasmalai", "jalebi", "sweet", "dessert", "mithai"],
    CURATED_MEAL_PHOTOS.gulabJamunDessert,
  ],
  [["dosa", "uttapam"], CURATED_MEAL_PHOTOS.masalaDosa],
  [["idli", "vada", "pongal"], CURATED_MEAL_PHOTOS.idliSambar],
  [["sambar", "south indian", "filter coffee"], CURATED_MEAL_PHOTOS.southIndianTiffin],
  [["biryani", "dum", "hyderabadi"], CURATED_MEAL_PHOTOS.dumBiryaniRaita],
  [["pulao", "jeera rice"], CURATED_MEAL_PHOTOS.vegBiryaniHandi],
  [["pav bhaji", "bhaji"], CURATED_MEAL_PHOTOS.pavBhajiTiffin],
  [["samosa", "pakora", "chaat"], CURATED_MEAL_PHOTOS.samosaPlatter],
  [["tiffin box", "dabba", "tiffin", "meal box"], CURATED_MEAL_PHOTOS.tiffinBoxSpread],
  [
    ["butter paneer", "shahi paneer", "kadai paneer", "makhani"],
    CURATED_MEAL_PHOTOS.butterPaneerMasala,
  ],
  [["naan", "garlic naan"], CURATED_MEAL_PHOTOS.garlicNaanCurry],
  [["tandoori", "tikka", "kebab"], CURATED_MEAL_PHOTOS.tandooriPlatter],
  [["rajma"], CURATED_MEAL_PHOTOS.rajmaChawal],
  [["paratha"], CURATED_MEAL_PHOTOS.alooParatha],
  [["paneer"], CURATED_MEAL_PHOTOS.paneerLababdar],
  [["dal", "khichdi"], CURATED_MEAL_PHOTOS.dalTadkaRoti],
  [["sabzi", "kadai", "curry meal"], CURATED_MEAL_PHOTOS.masalaCurriesSkillet],
  [
    ["deluxe thali", "special thali", "maharaja thali", "north indian"],
    CURATED_MEAL_PHOTOS.homestyleThali,
  ],
  [["thali"], CURATED_MEAL_PHOTOS.vegThali],
  [["breakfast"], CURATED_MEAL_PHOTOS.alooParatha],
  [["dinner"], CURATED_MEAL_PHOTOS.paneerLababdar],
];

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
 * and otherwise deterministically selecting across local and curated Unsplash categories.
 */
export function resolveDishPhotoUrl(photoUrl: string | null | undefined, seedKey: string): string {
  const custom = photoUrl?.trim();
  if (custom) {
    return custom;
  }

  const normalized = seedKey.trim().toLowerCase();
  for (const [keywords, candidateUrl] of DISH_KEYWORD_ROUTES) {
    if (keywords.some((keyword) => normalized.includes(keyword))) {
      return candidateUrl;
    }
  }

  const index = hashSeedKey(normalized) % CURATED_DISH_PHOTO_CATALOG.length;
  return CURATED_DISH_PHOTO_CATALOG[index] ?? CURATED_MEAL_PHOTOS.vegThali;
}

/**
 * Resolves a kitchen card cover URL, prioritizing a provided `photoUrl` when non-empty
 * and otherwise deterministically picking from the curated homestyle kitchen photo pool.
 */
export function resolveKitchenPhotoUrl(photoUrl: string | null | undefined, slug: string): string {
  const custom = photoUrl?.trim();
  if (custom) {
    return custom;
  }

  const normalized = slug.trim().toLowerCase();
  // Preserve offline-bundled assets for seeded `-demo` storefronts during local E2E runs.
  const catalog = normalized.endsWith("-demo")
    ? LOCAL_KITCHEN_PHOTO_CATALOG
    : CURATED_KITCHEN_PHOTO_CATALOG;
  const index = hashSeedKey(normalized) % catalog.length;
  return catalog[index] ?? CURATED_MEAL_PHOTOS.kitchenHeroPlatter;
}
