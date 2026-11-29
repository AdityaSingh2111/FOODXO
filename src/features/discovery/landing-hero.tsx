// src/features/discovery/landing-hero.tsx
// Warm editorial marketplace hero driven by centralised brandConfig with locality quick-picker.
import { ChefHat, MapPin, UtensilsCrossed } from "lucide-react";
import Link from "next/link";

import { Badge, Button } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";

export interface LandingLocalityPill {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}

export interface LandingHeroProps {
  /** Active service localities rendered as clickable quick-filter links. */
  readonly localities: readonly LandingLocalityPill[];
}

/**
 * Editorial hero card displaying `brandConfig` copy, primary/secondary portal CTAs,
 * and quick links into locality-filtered kitchen menus.
 */
export function LandingHero({ localities }: LandingHeroProps) {
  return (
    <section
      aria-labelledby="landing-hero-heading"
      className="border-border-subtle from-primary-subtle via-surface to-bg relative overflow-hidden rounded-[var(--card-radius)] border bg-gradient-to-br p-6 sm:p-10 lg:p-12"
    >
      <div className="max-w-3xl space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="accent" className="gap-1.5">
            <UtensilsCrossed aria-hidden="true" className="size-3.5" />
            <span>Fresh small-batch kitchens</span>
          </Badge>
          <span className="text-text-secondary text-xs font-medium">{brandConfig.name}</span>
        </div>

        <div className="space-y-3">
          <h1
            id="landing-hero-heading"
            className="font-display text-text-primary text-[length:var(--text-hero)] leading-[var(--text-hero--line-height)] font-extrabold tracking-[var(--text-hero--letter-spacing)]"
          >
            {brandConfig.description}
          </h1>
          <p className="text-text-secondary max-w-2xl text-sm leading-relaxed sm:text-base lg:text-lg">
            Pre-order honest, home-cooked lunches and dinners directly from FSSAI-verified home
            chefs in your neighbourhood before daily slot cut-offs close.
          </p>
        </div>

        <div className="flex flex-wrap gap-3 pt-1">
          <Button asChild size="lg">
            <Link href={routes.public.kitchens}>Browse Home Kitchens</Link>
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link href={routes.chef.dashboard}>
              <ChefHat aria-hidden="true" className="size-4" />
              <span>Chef Portal</span>
            </Link>
          </Button>
        </div>

        {localities.length > 0 ? (
          <nav
            aria-label="Quick locality selector"
            className="border-border-subtle/80 space-y-2 border-t pt-4"
          >
            <p className="text-text-secondary flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
              <MapPin aria-hidden="true" className="size-3.5" />
              <span>Jump to active locality</span>
            </p>
            <div className="flex flex-wrap gap-2">
              {localities.map((locality) => (
                <Button key={locality.id} asChild variant="secondary" size="md">
                  <Link
                    href={`${routes.public.kitchens}?locality=${encodeURIComponent(locality.slug)}`}
                  >
                    {locality.name}
                  </Link>
                </Button>
              ))}
            </div>
          </nav>
        ) : null}
      </div>
    </section>
  );
}
