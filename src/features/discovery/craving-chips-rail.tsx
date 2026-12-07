// src/features/discovery/craving-chips-rail.tsx
// Zomato-style photographic circular craving rail linking directly into filtered /kitchens discovery.
import Link from "next/link";

import { FoodImageWithFallback } from "@/components/patterns/food-image-with-fallback";
import { CURATED_MEAL_PHOTOS } from "@/config/meal-photos";
import { routes } from "@/config/routes";

const CRAVING_TILES = [
  {
    label: "Daily Tiffins",
    href: `${routes.public.kitchens}?tiffin=1`,
    photo: CURATED_MEAL_PHOTOS.tiffinBoxSpread,
  },
  {
    label: "Homestyle Thali",
    href: `${routes.public.kitchens}?q=Thali`,
    photo: CURATED_MEAL_PHOTOS.homestyleThali,
  },
  {
    label: "Lunch Specials",
    href: `${routes.public.kitchens}?slot=lunch`,
    photo: CURATED_MEAL_PHOTOS.rajmaChawal,
  },
  {
    label: "Dinner Meals",
    href: `${routes.public.kitchens}?slot=dinner`,
    photo: CURATED_MEAL_PHOTOS.butterPaneerMasala,
  },
  {
    label: "Parathas",
    href: `${routes.public.kitchens}?q=Paratha`,
    photo: CURATED_MEAL_PHOTOS.alooParatha,
  },
  {
    label: "Dal & Roti",
    href: `${routes.public.kitchens}?q=Dal`,
    photo: CURATED_MEAL_PHOTOS.dalTadkaRoti,
  },
  {
    label: "Breakfast",
    href: `${routes.public.kitchens}?slot=breakfast`,
    photo: CURATED_MEAL_PHOTOS.masalaDosa,
  },
  {
    label: "Pure Veg",
    href: `${routes.public.kitchens}?diet=pure_veg`,
    photo: CURATED_MEAL_PHOTOS.vegThali,
  },
] as const;

/**
 * Horizontal snap-scroll rail of 64px circular meal photos above concise labels, letting diners
 * tap straight into filtered meals above or near the mobile fold.
 */
export function CravingChipsRail() {
  return (
    <section aria-labelledby="craving-rail-heading" className="space-y-2.5">
      <h2
        id="craving-rail-heading"
        className="font-display text-text-primary text-base font-bold sm:text-lg"
      >
        What are you craving?
      </h2>
      <nav
        aria-label="Craving quick filters"
        data-testid="craving-chips-rail"
        className="-mx-4 flex snap-x snap-mandatory scrollbar-none gap-3.5 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0"
      >
        {CRAVING_TILES.map((tile) => (
          <Link
            key={tile.label}
            href={tile.href}
            className="focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] min-w-[72px] shrink-0 snap-start flex-col items-center gap-1.5 rounded-[var(--radius-md)] py-1 text-center transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-95 motion-reduce:transform-none motion-reduce:active:scale-100"
          >
            <span className="bg-surface-muted ring-border-subtle/70 relative h-16 w-16 overflow-hidden rounded-full shadow-sm ring-1">
              <FoodImageWithFallback
                src={tile.photo}
                alt=""
                sizes="64px"
                fallbackVariant="dish-veg"
                fallbackClassName="p-2"
              />
            </span>
            <span className="text-text-primary text-xs leading-tight font-medium whitespace-nowrap">
              {tile.label}
            </span>
          </Link>
        ))}
      </nav>
    </section>
  );
}
