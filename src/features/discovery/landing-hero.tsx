// src/features/discovery/landing-hero.tsx
// Asymmetric editorial split hero driven by brandConfig with above-the-fold mobile CTA and CulinaryArtwork.
import { ChefHat, Clock, ShieldCheck, UtensilsCrossed } from "lucide-react";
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
  /** Active service localities used strictly for the showcase stats count badge. */
  readonly localities?: readonly LandingLocalityPill[] | undefined;
  /** Optional count of verified public kitchens shown inside showcase stats. */
  readonly activeKitchenCount?: number | undefined;
}

/**
 * Compact, mobile-first editorial split hero keeping the brand headline, subtitle, and primary
 * `Order Fresh Meals` CTA above the fold on 390x844 viewports.
 */
export function LandingHero({ localities = [], activeKitchenCount }: LandingHeroProps) {
  const localityCount = localities.length;
  const kitchenStat =
    activeKitchenCount !== undefined && activeKitchenCount > 0
      ? `${activeKitchenCount} ${activeKitchenCount === 1 ? "Verified kitchen" : "Verified kitchens"}`
      : "FSSAI-verified kitchens";

  return (
    <section
      aria-labelledby="landing-hero-heading"
      className="border-border-subtle from-primary-subtle via-surface to-bg relative overflow-hidden rounded-[var(--card-radius)] border bg-gradient-to-br p-4 sm:p-8 lg:p-12"
    >
      <div className="grid gap-5 sm:gap-7 lg:grid-cols-12 lg:items-center lg:gap-8">
        <div className="space-y-4 lg:col-span-7">
          <div className="hero-enter flex flex-wrap items-center gap-2">
            <Badge variant="accent" className="gap-1.5">
              <UtensilsCrossed aria-hidden="true" className="size-3.5" />
              <span>{brandConfig.name}</span>
            </Badge>
            <span className="text-text-secondary text-xs font-medium">
              {brandConfig.supportingMessage}
            </span>
          </div>

          <div className="space-y-2">
            <h1
              id="landing-hero-heading"
              className="hero-enter hero-enter-delay-1 font-display text-text-primary text-[length:var(--text-hero)] leading-[var(--text-hero--line-height)] font-extrabold tracking-[var(--text-hero--letter-spacing)]"
            >
              {brandConfig.tagline}
            </h1>
            <p className="hero-enter hero-enter-delay-2 text-text-secondary max-w-xl text-sm leading-relaxed sm:text-base lg:text-lg">
              {brandConfig.description}
            </p>
          </div>

          <div className="hero-enter hero-enter-delay-3 flex flex-wrap gap-2.5 pt-0.5 sm:gap-3">
            <Button asChild size="lg">
              <Link href={routes.public.kitchens}>Order Fresh Meals</Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href={routes.public.partner}>
                <ChefHat aria-hidden="true" className="size-4" />
                <span>Partner as a Home Chef</span>
              </Link>
            </Button>
          </div>
        </div>

        <div className="lg:col-span-5">
          <Card className="hero-platter-float border-border bg-surface-raised/90 overflow-hidden shadow-md backdrop-blur-sm">
            <div className="from-primary-subtle via-surface to-surface-muted border-border-subtle relative aspect-[16/10] w-full border-b bg-gradient-to-br p-4">
              <CulinaryArtwork variant="hero-platter" />
              <div className="absolute right-3 bottom-3 left-3 flex flex-wrap gap-2">
                <Badge variant="success" className="bg-surface-overlay/95 gap-1">
                  <ShieldCheck aria-hidden="true" className="size-3.5" />
                  <span>{kitchenStat}</span>
                </Badge>
                {localityCount > 0 ? (
                  <Badge variant="neutral" className="bg-surface-overlay/95 tabular-nums-currency">
                    {localityCount} {localityCount === 1 ? "Area" : "Areas"} live
                  </Badge>
                ) : null}
              </div>
            </div>

            <CardContent className="space-y-2.5 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-text-primary text-sm font-semibold">
                  Today&apos;s Meal Slots (IST)
                </p>
                <Badge variant="accent">Batch-cooked</Badge>
              </div>
              <div className="border-border-subtle bg-surface space-y-1 rounded-[var(--radius-lg)] border p-3 text-xs">
                <div className="text-text-primary flex items-center justify-between font-medium">
                  <span className="flex items-center gap-1.5">
                    <Clock aria-hidden="true" className="text-primary size-3.5" />
                    Lunch &amp; Dinner
                  </span>
                  <span className="text-success font-semibold">Made to order</span>
                </div>
                <p className="text-text-secondary leading-relaxed">
                  Limited portions per slot, upfront cut-offs, and simple UPI checkout.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}
