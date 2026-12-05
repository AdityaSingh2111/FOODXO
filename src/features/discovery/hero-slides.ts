// src/features/discovery/hero-slides.ts
// Authoritative 3-slide homepage hero narrative, route CTAs, and safe image fallback resolution.
import { brandConfig } from "@/config/brand";
import { CURATED_LOCAL_MEAL_PHOTOS } from "@/config/meal-photos";
import { routes } from "@/config/routes";
import { sanitizePublicHttpsImageUrl } from "@/lib/config/site-url";

export interface LandingLocalityPill {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}

export interface HeroSlide {
  readonly id: string;
  readonly badge: string;
  readonly title: string;
  readonly subtitle: string;
  readonly primaryCta: { readonly label: string; readonly href: string };
  readonly secondaryCta: { readonly label: string; readonly href: string };
  readonly imageSrc: string;
  readonly fallbackImageSrc: string;
  readonly imageAlt: string;
}

/** Validates a custom hero image URL (local path or `https://`), falling back cleanly if unsafe. */
export function resolveSafeHeroImageUrl(candidate: string | null | undefined, fb: string): string {
  const t = candidate?.trim();
  if (!t) return fb;
  return t.startsWith("/") && !t.startsWith("//") && !t.includes("..") && !/\/kyc\/|\s/i.test(t)
    ? t
    : (sanitizePublicHttpsImageUrl(t) ?? fb);
}

/** Resolves the active image source for a slide, falling back cleanly if the primary URL failed. */
export function pickSlideImageSrc(s: HeroSlide, failed: Readonly<Record<string, true>>) {
  const p = resolveSafeHeroImageUrl(s.imageSrc, s.fallbackImageSrc);
  return !failed[p] ? p : failed[s.fallbackImageSrc] ? null : s.fallbackImageSrc;
}

/** Builds the 3 homepage hero slides using `brandConfig`, `routes`, and optional image overrides. */
export function getDefaultHeroSlides(
  imageOverrides?: readonly (string | null | undefined)[]
): readonly HeroSlide[] {
  const pick = (i: number, fb: string) =>
    resolveSafeHeroImageUrl(imageOverrides?.[i] ?? brandConfig.media?.heroImages?.[i], fb);
  return [
    {
      id: "home-cooked-meals",
      badge: `Ghar Ka Khana • ${brandConfig.name}`,
      title: "Real Home-Cooked Meals, Made Fresh Near You",
      subtitle:
        "Order wholesome lunches and dinners cooked in small batches by verified neighbourhood home chefs—zero cloud-kitchen shortcuts.",
      primaryCta: { label: "Explore Kitchens", href: routes.public.kitchens },
      secondaryCta: { label: "Daily Tiffins", href: `${routes.public.kitchens}?tab=tiffins` },
      imageSrc: pick(0, CURATED_LOCAL_MEAL_PHOTOS.kitchenHeroPlatter),
      fallbackImageSrc: CURATED_LOCAL_MEAL_PHOTOS.kitchenHeroPlatter,
      imageAlt: "Overhead spread of warm Indian home-cooked dishes, dal, paneer, and phulkas",
    },
    {
      id: "daily-tiffins",
      badge: "Flexible 15 & 30-Day Plans",
      title: "Hassle-Free Daily Tiffins for Office & Students",
      subtitle:
        "Subscribe to home-style lunch or dinner plans with easy meal-skip cutoffs, transparent pricing, and reliable doorstep delivery.",
      primaryCta: { label: "View Tiffin Plans", href: `${routes.public.kitchens}?tab=tiffins` },
      secondaryCta: { label: "How It Works", href: routes.public.support },
      imageSrc: pick(1, CURATED_LOCAL_MEAL_PHOTOS.vegThali),
      fallbackImageSrc: CURATED_LOCAL_MEAL_PHOTOS.vegThali,
      imageAlt: "Homestyle daily tiffin thali with seasonal sabzi, dal, steamed rice, and phulkas",
    },
    {
      id: "fssai-verified-chefs",
      badge: "100% FSSAI-Verified Chefs",
      title: "Cooked in Clean Home Kitchens You Can Trust",
      subtitle:
        "Every partner kitchen passes identity, address, and FSSAI checks before serving a single plate—backed by verified buyer ratings.",
      primaryCta: { label: "Browse Verified Chefs", href: `${routes.public.kitchens}?verified=1` },
      secondaryCta: { label: "Cook With Us", href: routes.public.partnerApply },
      imageSrc: pick(2, CURATED_LOCAL_MEAL_PHOTOS.dalTadkaRoti),
      fallbackImageSrc: CURATED_LOCAL_MEAL_PHOTOS.dalTadkaRoti,
      imageAlt: "Freshly tempered dal tadka and whole-wheat rotis from a verified home kitchen",
    },
  ];
}
