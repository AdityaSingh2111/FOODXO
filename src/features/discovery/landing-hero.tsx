// src/features/discovery/landing-hero.tsx
// Food-first hero banner showing edge-to-edge culinary photography under a dark scrim on mobile and crisp split editorial on desktop.
import { ShieldCheck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { Button } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { CURATED_MEAL_PHOTOS } from "@/config/meal-photos";
import { routes } from "@/config/routes";

export interface LandingLocalityPill {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}

export interface LandingHeroProps {
  /** Active service localities used strictly for the live neighborhood pill. */
  readonly localities?: readonly LandingLocalityPill[] | undefined;
  /** Optional count of verified public kitchens shown when localities aren't passed. */
  readonly activeKitchenCount?: number | undefined;
}

/**
 * Compact, high-appetite consumer banner featuring real homestyle platter photography above the
 * mobile fold behind a warm dark scrim, transitioning to an edge-to-edge split on `lg+` screens.
 */
export function LandingHero({ localities = [], activeKitchenCount }: LandingHeroProps) {
  const localityCount = localities.length;
  const liveLabel =
    localityCount > 0
      ? `${localityCount} ${localityCount === 1 ? "Neighborhood" : "Neighborhoods"} Live`
      : activeKitchenCount !== undefined && activeKitchenCount > 0
        ? `${activeKitchenCount} ${activeKitchenCount === 1 ? "Verified Kitchen" : "Verified Kitchens"} Live`
        : "Cooked Fresh Daily";

  return (
    <section
      aria-labelledby="landing-hero-heading"
      className="lg:bg-surface lg:ring-border-subtle/60 relative overflow-hidden rounded-[var(--card-radius)] bg-stone-950 shadow-[var(--shadow-sm)] lg:grid lg:grid-cols-12 lg:items-stretch lg:ring-1"
    >
      <div className="lg:text-text-primary relative z-[2] flex min-h-[228px] flex-col justify-end space-y-3 p-5 text-white sm:min-h-[256px] sm:p-6 lg:col-span-7 lg:min-h-0 lg:justify-center lg:p-8">
        <div className="hero-enter flex flex-wrap items-center gap-2">
          <span className="lg:border-success/25 lg:bg-success-bg lg:text-success inline-flex items-center gap-1.5 rounded-[var(--badge-radius)] border border-white/25 bg-stone-900/75 px-2.5 py-0.5 text-xs font-semibold text-white backdrop-blur-xs">
            <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0" />
            <span>{liveLabel}</span>
          </span>
        </div>

        <div className="space-y-1.5">
          <h1
            id="landing-hero-heading"
            className="hero-enter hero-enter-delay-1 font-display lg:text-text-primary text-[length:var(--text-editorial)] leading-[1.12] font-extrabold tracking-tight text-white lg:text-[length:var(--text-hero)] lg:leading-[var(--text-hero--line-height)] lg:tracking-[var(--text-hero--letter-spacing)]"
          >
            {brandConfig.tagline}
          </h1>
          <p className="hero-enter hero-enter-delay-2 lg:text-text-secondary line-clamp-2 max-w-lg text-sm leading-relaxed text-stone-200 sm:text-base">
            {brandConfig.description}
          </p>
        </div>

        <div className="hero-enter hero-enter-delay-3 pt-0.5">
          <Button asChild size="lg">
            <Link href={routes.public.kitchens}>Browse Kitchens</Link>
          </Button>
        </div>
      </div>

      <div className="absolute inset-0 z-0 overflow-hidden lg:relative lg:inset-auto lg:col-span-5 lg:min-h-[296px]">
        <Image
          unoptimized
          priority
          fill
          decoding="sync"
          src={CURATED_MEAL_PHOTOS.kitchenHeroPlatter}
          alt="Overhead spread of warm Indian home-cooked dishes, dal, paneer, and phulkas"
          sizes="(max-width: 1024px) 100vw, 42vw"
          className="object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-stone-950/55 to-stone-950/20 lg:hidden"
        />
      </div>
    </section>
  );
}
