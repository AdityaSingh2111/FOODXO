// src/app/tiffins/page.tsx
// Cookie-free ISR national Daily Tiffins discovery hub showcasing tiffin-enabled home kitchens and localities.
import { CalendarClock, ChevronRight, ShieldCheck, UtensilsCrossed } from "lucide-react";
import Link from "next/link";

import { Badge, Button, EmptyState } from "@/components/ui";
import { brandConfig, getCanonicalSiteUrl } from "@/config/brand";
import { routes } from "@/config/routes";
import { KitchenCard, toPublicKitchenCardData } from "@/features/discovery/kitchen-card";
import { LocalitySeoLinksStrip } from "@/features/discovery/locality-seo-links-strip";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { filterAndSortDiscoveryKitchens } from "@/lib/domain/kitchen-discovery";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { buildBreadcrumbJsonLd, serializeJsonLd } from "@/lib/seo/structured-data";
import { buildLocalityItemListJsonLd } from "@/lib/seo/structured-data-hubs";
import { formatInrFromPaise } from "@/lib/utils/money";
import { getCachedActiveLocalities, getCachedPublicKitchens } from "@/server/cache/catalog-cache";

import type { CachedPublicKitchen } from "@/lib/domain/kitchen-discovery";
import type { Metadata } from "next";

export const revalidate = 300;

function findLowestPerMealPaise(kitchens: readonly CachedPublicKitchen[]): number | null {
  let lowest: number | null = null;
  for (const kitchen of kitchens) {
    if (kitchen.lowestPerMealPaise && kitchen.lowestPerMealPaise > 0) {
      if (lowest === null || kitchen.lowestPerMealPaise < lowest) {
        lowest = kitchen.lowestPerMealPaise;
      }
    }
  }
  return lowest;
}

/** Builds metadata for the public `/tiffins` daily subscription discovery hub. */
export async function generateMetadata(): Promise<Metadata> {
  const allKitchens = await getCachedPublicKitchens().catch(() => []);
  const tiffinRaw = allKitchens.filter((kitchen) => kitchen.hasTiffinPlans);
  const lowestPaise = findLowestPerMealPaise(tiffinRaw);
  const priceSnippet = lowestPaise ? ` starting from ${formatInrFromPaise(lowestPaise)}/meal` : "";

  return buildPageMetadata({
    title: "Daily Homemade Tiffin Subscriptions",
    description: `Subscribe to fresh homemade lunch and dinner tiffin plans${priceSnippet} from FSSAI-verified home kitchens with flexible meal skips on ${brandConfig.name}.`,
    canonicalPath: routes.public.tiffins,
  });
}

/** Public `/tiffins` discovery page served via cookie-free ISR. */
export default async function TiffinsHubPage() {
  const [localities, allKitchens] = await Promise.all([
    getCachedActiveLocalities().catch(() => []),
    getCachedPublicKitchens().catch(() => []),
  ]);

  const tiffinRaw = allKitchens.filter((kitchen) => kitchen.hasTiffinPlans);
  const tiffinKitchens = filterAndSortDiscoveryKitchens(tiffinRaw, { sortBy: "price_asc" });
  const lowestPerMealPaise = findLowestPerMealPaise(tiffinRaw);
  const baseUrl = getCanonicalSiteUrl();
  const hubUrl = `${baseUrl}${routes.public.tiffins}`;

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", url: `${baseUrl}${routes.public.home}` },
    { name: "Daily Tiffins", url: hubUrl },
  ]);

  const itemListJsonLd = buildLocalityItemListJsonLd({
    name: `Daily Homemade Tiffin Kitchens on ${brandConfig.name}`,
    description: `Verified home kitchens offering daily, weekly, and monthly homemade tiffins on ${brandConfig.name}.`,
    url: hubUrl,
    items: tiffinKitchens.map((kitchen) => ({
      name: kitchen.displayName,
      url: `${baseUrl}${routes.public.kitchen(kitchen.slug)}`,
    })),
  });

  const headerLocalities = localities.map((loc) => ({
    id: loc.id,
    slug: loc.slug,
    name: loc.name,
  }));
  const stripLocalities = localities.map((loc) => ({
    id: loc.id,
    slug: loc.slug,
    name: loc.name,
    city: loc.city,
  }));

  return (
    <AuthenticatedMarketplaceShell
      sessionMode="static"
      chromeMode="editorial"
      localities={headerLocalities}
      mobileHeader={{
        title: "Daily Tiffins",
        backHref: routes.public.home,
        backLabel: "Back to home",
        showAccount: true,
      }}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      {itemListJsonLd ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(itemListJsonLd) }}
        />
      ) : null}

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
          <span className="text-text-primary px-1 font-semibold">Daily Tiffins</span>
        </nav>

        <header className="bg-surface ring-border-subtle/60 space-y-4 rounded-[var(--card-radius)] p-5 shadow-[var(--shadow-sm)] ring-1 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success">
              <ShieldCheck aria-hidden="true" className="mr-1 size-3.5" />
              FSSAI-Verified Home Kitchens
            </Badge>
            <Badge variant="neutral">
              <CalendarClock aria-hidden="true" className="mr-1 size-3.5" />
              Trial, Weekly &amp; Monthly Plans
            </Badge>
          </div>

          <h1 className="font-display text-text-primary text-2xl font-extrabold tracking-tight sm:text-3xl">
            Daily Homemade Tiffin Services
          </h1>
          <p className="text-text-secondary max-w-3xl text-sm leading-relaxed sm:text-base">
            Subscribe to rotating Mon–Sun home-cooked breakfast, lunch, and dinner dabbas
            {lowestPerMealPaise
              ? ` starting from ${formatInrFromPaise(lowestPerMealPaise)}/meal`
              : ""}
            . Skip meals before IST cut-offs without losing paid credits.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button asChild size="lg">
              <Link href={`${routes.public.kitchens}?tiffin=1`}>Filter Tiffin Kitchens</Link>
            </Button>
            <Button asChild variant="outline" size="md">
              <Link href={routes.public.kitchens}>Browse All Kitchens</Link>
            </Button>
          </div>
        </header>

        <section aria-labelledby="tiffin-hub-kitchens-heading" className="space-y-4">
          <h2
            id="tiffin-hub-kitchens-heading"
            className="font-display text-text-primary text-lg font-bold sm:text-xl"
          >
            Kitchens Offering Daily Tiffin Subscriptions
          </h2>

          {tiffinKitchens.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {tiffinKitchens.map((kitchen, index) => (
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
              title="No daily tiffin plans live yet"
              description={`Verified home kitchens on ${brandConfig.name} are adding weekly and monthly tiffin subscriptions soon.`}
              action={
                <Button asChild variant="outline" size="md">
                  <Link href={routes.public.kitchens}>Browse Home Kitchens</Link>
                </Button>
              }
            />
          )}
        </section>

        <LocalitySeoLinksStrip
          localities={stripLocalities}
          heading="Explore Neighbourhood Tiffin Services"
        />
      </div>
    </AuthenticatedMarketplaceShell>
  );
}
