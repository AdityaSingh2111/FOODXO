// src/features/discovery/landing-hero.tsx
// Compact food-first consumer hero keeping live kitchens above or near the mobile fold.
import { Clock, ShieldCheck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { Badge, Button, Card, CardContent } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { CURATED_MEAL_PHOTOS } from "@/config/meal-photos";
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
 * Compact, mobile-first editorial banner keeping `brandConfig.tagline`, live verified-kitchen
 * count, and primary `Explore Kitchens` CTA tight so real kitchens appear right away on mobile.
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
      className="border-border-subtle from-primary-subtle via-surface to-bg relative overflow-hidden rounded-[var(--card-radius)] border bg-gradient-to-br p-4 sm:p-6 lg:p-8"
    >
      <div className="grid gap-5 lg:grid-cols-12 lg:items-center lg:gap-8">
        <div className="space-y-3 lg:col-span-7">
          <div className="hero-enter flex flex-wrap items-center gap-2">
            <Badge variant="success" className="gap-1">
              <ShieldCheck aria-hidden="true" className="size-3.5" />
              <span>{kitchenStat}</span>
            </Badge>
            {localityCount > 0 ? (
              <Badge variant="neutral" className="tabular-nums-currency">
                {localityCount} {localityCount === 1 ? "Area" : "Areas"} live
              </Badge>
            ) : null}
            <span className="text-text-secondary text-xs font-medium">
              {brandConfig.supportingMessage}
            </span>
          </div>

          <div className="space-y-1.5">
            <h1
              id="landing-hero-heading"
              className="hero-enter hero-enter-delay-1 font-display text-text-primary text-[length:var(--text-hero)] leading-[var(--text-hero--line-height)] font-extrabold tracking-[var(--text-hero--letter-spacing)]"
            >
              {brandConfig.tagline}
            </h1>
            <p className="hero-enter hero-enter-delay-2 text-text-secondary max-w-xl text-sm leading-relaxed sm:text-base">
              {brandConfig.description}
            </p>
          </div>

          <div className="hero-enter hero-enter-delay-3 pt-0.5">
            <Button asChild size="lg">
              <Link href={routes.public.kitchens}>Explore Kitchens</Link>
            </Button>
          </div>
        </div>

        <div className="hidden lg:col-span-5 lg:block">
          <Card className="hero-platter-float border-border bg-surface-raised/90 overflow-hidden shadow-md backdrop-blur-sm">
            <div className="from-primary-subtle via-surface to-surface-muted border-border-subtle relative aspect-[16/10] w-full overflow-hidden border-b bg-gradient-to-br">
              <Image
                unoptimized
                fill
                loading="eager"
                decoding="sync"
                src={CURATED_MEAL_PHOTOS.kitchenHeroPlatter}
                alt="Overhead spread of warm Indian home-cooked dishes, dal, paneer, and phulkas"
                sizes="(max-width: 1024px) 0px, 40vw"
                className="object-cover"
              />
            </div>

            <CardContent className="space-y-2 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-text-primary text-sm font-semibold">
                  Today&apos;s Meal Slots
                </p>
                <Badge variant="accent">Cooked fresh</Badge>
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
                  Order fresh batches before kitchen cut-off with simple UPI checkout.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}
