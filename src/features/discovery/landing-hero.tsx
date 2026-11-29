// src/features/discovery/landing-hero.tsx
// Asymmetric editorial split hero driven by brandConfig with CulinaryArtwork showcase and locality bar.
import { ChefHat, Clock, MapPin, ShieldCheck, UtensilsCrossed } from "lucide-react";
import Link from "next/link";

import { CulinaryArtwork } from "@/components/patterns";
import { Badge, Button, Card, CardContent } from "@/components/ui";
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
  /** Optional count of verified public kitchens shown inside showcase stats. */
  readonly activeKitchenCount?: number | undefined;
}

/**
 * Asymmetric editorial split hero (`7/5` on desktop) combining `brandConfig` display copy,
 * CTAs, interactive locality quick-jump bar, and layered `CulinaryArtwork` preview card.
 */
export function LandingHero({ localities, activeKitchenCount }: LandingHeroProps) {
  const localityCount = localities.length;
  const kitchenStat =
    activeKitchenCount !== undefined && activeKitchenCount > 0
      ? `${activeKitchenCount} ${activeKitchenCount === 1 ? "Verified kitchen" : "Verified kitchens"}`
      : "FSSAI-Verified kitchens";

  return (
    <section
      aria-labelledby="landing-hero-heading"
      className="border-border-subtle from-primary-subtle via-surface to-bg relative overflow-hidden rounded-[var(--card-radius)] border bg-gradient-to-br p-6 sm:p-10 lg:p-12"
    >
      <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
        {/* Left column: display headline, CTAs & locality quick-jump bar */}
        <div className="space-y-5 lg:col-span-7">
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
              Pre-order wholesome home-cooked lunches and dinners directly from verified kitchen
              artisans in your neighbourhood before daily cut-offs close.
            </p>
          </div>

          <div className="flex flex-wrap gap-3 pt-1">
            <Button asChild size="lg">
              <Link href={routes.public.kitchens}>Explore Home Kitchens</Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href={routes.chef.dashboard}>
                <ChefHat aria-hidden="true" className="size-4" />
                <span>Partner as a Home Chef</span>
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

        {/* Right column: layered CulinaryArtwork & daily meal-slot showcase card */}
        <div className="lg:col-span-5">
          <Card className="border-border bg-surface-raised/90 overflow-hidden shadow-md backdrop-blur-sm">
            <div className="from-primary-subtle via-surface to-surface-muted border-border-subtle relative aspect-[16/10] w-full border-b bg-gradient-to-br p-4">
              <CulinaryArtwork variant="hero-platter" />
              <div className="absolute right-3 bottom-3 left-3 flex flex-wrap gap-2">
                <Badge variant="success" className="bg-surface-overlay/95 gap-1">
                  <ShieldCheck aria-hidden="true" className="size-3.5" />
                  <span>{kitchenStat}</span>
                </Badge>
                {localityCount > 0 ? (
                  <Badge variant="neutral" className="bg-surface-overlay/95 tabular-nums-currency">
                    {localityCount} {localityCount === 1 ? "Locality" : "Localities"} live
                  </Badge>
                ) : null}
              </div>
            </div>

            <CardContent className="space-y-3 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-text-primary text-sm font-semibold">
                  Daily Batch Pre-Orders (IST)
                </p>
                <Badge variant="accent">Small-batch</Badge>
              </div>
              <div className="border-border-subtle bg-surface space-y-1.5 rounded-[var(--radius-lg)] border p-3 text-xs">
                <div className="text-text-primary flex items-center justify-between font-medium">
                  <span className="flex items-center gap-1.5">
                    <Clock aria-hidden="true" className="text-primary size-3.5" />
                    Lunch &amp; Dinner Windows
                  </span>
                  <span className="text-success font-semibold">Freshly Cooked</span>
                </div>
                <p className="text-text-secondary leading-relaxed">
                  Limited portions per slot, upfront cut-off countdowns, and transparent UPI
                  payment.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}
