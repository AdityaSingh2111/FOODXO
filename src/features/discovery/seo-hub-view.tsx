// src/features/discovery/seo-hub-view.tsx
// Accessible ISR landing view for /localities/[city]/[slug] and /tiffins/[city]/[slug] SEO hubs.
import { CalendarClock, ChevronRight, MapPin, ShieldCheck, UtensilsCrossed } from "lucide-react";
import Link from "next/link";

import { Badge, Button, EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import { KitchenCard, toPublicKitchenCardData } from "@/features/discovery/kitchen-card";
import { LocalitySeoLinksStrip } from "@/features/discovery/locality-seo-links-strip";
import { TiffinHubCadencePanel } from "@/features/discovery/tiffin-hub-cadence-panel";

import type { DiscoveryKitchenSummary } from "@/lib/domain/kitchen-discovery";
import type { LocalityMergedEnrichment } from "@/lib/seo/locality-enrichment";
import type { FaqJsonLdItem } from "@/lib/seo/structured-data-hubs";

export interface SeoHubLocalityInfo {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly city: string;
  readonly citySlug: string;
  readonly stateName: string;
}

export interface SeoHubViewProps {
  readonly mode: "locality" | "tiffin";
  readonly locality: SeoHubLocalityInfo;
  readonly h1: string;
  readonly heroLead: string;
  readonly highlights: readonly string[];
  readonly faqs: readonly FaqJsonLdItem[];
  readonly kitchens: readonly DiscoveryKitchenSummary[];
  readonly secondaryKitchens?: readonly DiscoveryKitchenSummary[] | undefined;
  readonly enrichment?: LocalityMergedEnrichment | undefined;
  readonly otherLocalities: readonly SeoHubLocalityInfo[];
}

/**
 * Pure editorial-grade hub layout surfacing local kitchens, tiffin cadences, visible FAQs, and internal links.
 */
export function SeoHubView({
  mode,
  locality,
  h1,
  heroLead,
  highlights,
  faqs,
  kitchens,
  secondaryKitchens = [],
  enrichment,
  otherLocalities,
}: SeoHubViewProps) {
  const isTiffinHub = mode === "tiffin";
  const primaryFilterHref = isTiffinHub
    ? `${routes.public.kitchens}?locality=${encodeURIComponent(locality.slug)}&tiffin=1`
    : `${routes.public.kitchens}?locality=${encodeURIComponent(locality.slug)}`;
  const siblingHubHref = isTiffinHub
    ? routes.public.locality(locality.citySlug, locality.slug)
    : routes.public.tiffinLocality(locality.citySlug, locality.slug);
  const sectionRootHref = isTiffinHub ? routes.public.tiffins : routes.public.kitchens;
  const sectionRootLabel = isTiffinHub ? "Daily Tiffins" : "Kitchens";
  const cityHubHref = isTiffinHub
    ? routes.public.tiffinCity(locality.citySlug)
    : routes.public.localityCity(locality.citySlug);

  return (
    <div className="space-y-6 sm:space-y-8">
      <nav
        aria-label="Breadcrumb"
        className="text-text-secondary flex flex-wrap items-center gap-1 text-xs sm:text-sm"
      >
        <Link
          href={routes.public.home}
          className="hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center px-1 font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Home
        </Link>
        <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
        <Link
          href={sectionRootHref}
          className="hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center px-1 font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {sectionRootLabel}
        </Link>
        <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
        <Link
          href={cityHubHref}
          className="hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center px-1 font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {locality.city}
        </Link>
        <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
        <span className="text-text-primary px-1 font-semibold">
          {isTiffinHub ? `${locality.name} Daily Tiffins` : locality.name}
        </span>
      </nav>

      <header className="bg-surface ring-border-subtle/60 space-y-4 rounded-[var(--card-radius)] p-5 shadow-[var(--shadow-sm)] ring-1 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success">
            <ShieldCheck aria-hidden="true" className="mr-1 size-3.5" />
            FSSAI-Verified Home Chefs
          </Badge>
          <Badge variant="neutral">
            <CalendarClock aria-hidden="true" className="mr-1 size-3.5" />
            {locality.city}, {locality.stateName}
          </Badge>
          {enrichment?.pincodesSummary ? (
            <Badge variant="neutral">
              <MapPin aria-hidden="true" className="mr-1 size-3.5" />
              {enrichment.pincodesSummary}
            </Badge>
          ) : null}
        </div>

        <h1 className="font-display text-text-primary text-2xl font-extrabold tracking-tight sm:text-3xl">
          {h1}
        </h1>
        <p className="text-text-secondary max-w-3xl text-sm leading-relaxed sm:text-base">
          {heroLead}
        </p>

        {enrichment && enrichment.signals.popularDishes.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-text-secondary text-xs font-semibold">Popular dishes:</span>
            {enrichment.signals.popularDishes.map((dish) => (
              <Badge key={dish} variant="neutral">
                {dish}
              </Badge>
            ))}
          </div>
        ) : null}

        <ul className="text-text-secondary grid gap-2 text-xs sm:grid-cols-3 sm:text-sm">
          {highlights.map((point) => (
            <li
              key={point}
              className="border-border-subtle bg-surface-muted rounded-[var(--radius-md)] border px-3 py-2"
            >
              {point}
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button asChild size="lg">
            <Link href={primaryFilterHref}>
              {isTiffinHub
                ? `Explore ${locality.name} Tiffin Kitchens`
                : `Order Food in ${locality.name}`}
            </Link>
          </Button>
          <Button asChild variant="outline" size="md">
            <Link href={siblingHubHref}>
              {isTiffinHub
                ? `All Home Food in ${locality.name}`
                : `Daily Tiffins in ${locality.name}`}
            </Link>
          </Button>
        </div>
      </header>

      {isTiffinHub ? (
        <TiffinHubCadencePanel
          areaName={locality.name}
          enrichment={enrichment}
          kitchens={kitchens.length > 0 ? kitchens : secondaryKitchens}
        />
      ) : null}

      <section aria-labelledby="hub-kitchens-heading" className="space-y-4">
        <h2
          id="hub-kitchens-heading"
          className="font-display text-text-primary text-lg font-bold sm:text-xl"
        >
          {isTiffinHub
            ? `Weekly & Monthly Tiffin Kitchens in ${locality.name}`
            : `Approved Home Kitchens in ${locality.name}`}
        </h2>

        {kitchens.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {kitchens.map((kitchen, index) => (
              <KitchenCard
                key={kitchen.id}
                kitchen={toPublicKitchenCardData(kitchen)}
                priority={index < 2}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<UtensilsCrossed className="size-5" />}
            title={
              isTiffinHub
                ? `No daily tiffin plans live in ${locality.name} yet`
                : `No home kitchens live in ${locality.name} yet`
            }
            description={`New FSSAI-verified chefs in ${locality.name} are onboarded every week. Browse nearby kitchens or become a partner chef.`}
            action={
              <Button asChild variant="outline" size="md">
                <Link href={routes.public.partner}>Partner as a Home Chef</Link>
              </Button>
            }
          />
        )}
      </section>

      {secondaryKitchens.length > 0 ? (
        <section aria-labelledby="hub-other-kitchens-heading" className="space-y-4">
          <h2
            id="hub-other-kitchens-heading"
            className="font-display text-text-primary text-lg font-bold"
          >
            More Verified Kitchens in {locality.name}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {secondaryKitchens.map((kitchen) => (
              <KitchenCard key={kitchen.id} kitchen={toPublicKitchenCardData(kitchen)} />
            ))}
          </div>
        </section>
      ) : null}

      <section
        aria-labelledby="hub-faqs-heading"
        className="border-border-subtle bg-surface space-y-3 rounded-[var(--card-radius)] border p-4 shadow-[var(--shadow-sm)] sm:p-6"
      >
        <h2 id="hub-faqs-heading" className="font-display text-text-primary text-lg font-bold">
          {locality.name} Delivery &amp; Ordering FAQs
        </h2>
        <div className="divide-border-subtle divide-y">
          {faqs.map((faq) => (
            <div key={faq.question} className="space-y-1 py-3 first:pt-1 last:pb-1">
              <h3 className="font-display text-text-primary text-sm font-semibold sm:text-base">
                {faq.question}
              </h3>
              <p className="text-text-secondary text-xs leading-relaxed sm:text-sm">
                {faq.answerText}
              </p>
            </div>
          ))}
        </div>
      </section>

      <LocalitySeoLinksStrip
        localities={otherLocalities}
        heading="Explore More Neighbourhood Kitchens & Tiffins"
      />
    </div>
  );
}
