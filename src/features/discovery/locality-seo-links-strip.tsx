// src/features/discovery/locality-seo-links-strip.tsx
// Accessible internal link strip connecting marketplace visitors and crawlers to city, locality & tiffin hubs.
import { Building2, MapPin, Utensils } from "lucide-react";
import Link from "next/link";

import { routes } from "@/config/routes";
import { slugifyCity } from "@/lib/seo/locality-seo-copy";

export interface SeoLocalityLinkItem {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly city: string;
}

export interface LocalitySeoLinksStripProps {
  /** Active database localities rendered as clean SEO hub cross-links. */
  readonly localities: readonly SeoLocalityLinkItem[];
  /** Optional heading override for hub-page neighbour sections. */
  readonly heading?: string | undefined;
}

/**
 * Compact responsive strip of 44px+ links to `/localities/[city]`,
 * `/localities/[city]/[slug]`, and `/tiffins/[city]/[slug]` hubs.
 */
export function LocalitySeoLinksStrip({
  localities,
  heading = "Popular Localities & Tiffin Areas",
}: LocalitySeoLinksStripProps) {
  if (localities.length === 0) return null;

  const uniqueCities = Array.from(
    new Map(localities.map((loc) => [slugifyCity(loc.city), loc.city])).entries()
  );

  return (
    <section
      aria-labelledby="seo-locality-strip-heading"
      className="border-border-subtle bg-surface space-y-3 rounded-[var(--card-radius)] border p-4 shadow-[var(--shadow-sm)] sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="seo-locality-strip-heading"
          className="font-display text-text-primary text-base font-bold sm:text-lg"
        >
          {heading}
        </h2>
        <div className="flex flex-wrap gap-1.5">
          {uniqueCities.map(([citySlug, cityName]) => (
            <Link
              key={citySlug}
              href={routes.public.localityCity(citySlug)}
              className="border-border-subtle bg-surface-muted text-text-secondary hover:border-primary/40 hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center gap-1.5 rounded-[var(--badge-radius)] border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <Building2 aria-hidden="true" className="size-3.5 shrink-0" />
              <span>{cityName} Hub</span>
            </Link>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {localities.map((locality) => {
          const citySlug = slugifyCity(locality.city);
          return (
            <div key={locality.id} className="inline-flex flex-wrap items-center gap-1.5">
              <Link
                href={routes.public.locality(citySlug, locality.slug)}
                className="border-border-subtle bg-surface-raised text-text-primary hover:border-primary/40 hover:text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center gap-1.5 rounded-[var(--badge-radius)] border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:text-sm"
              >
                <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                <span>Home Food in {locality.name}</span>
              </Link>
              <Link
                href={routes.public.tiffinLocality(citySlug, locality.slug)}
                className="border-primary/25 bg-primary-subtle/50 text-primary hover:bg-primary-subtle focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center gap-1.5 rounded-[var(--badge-radius)] border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:text-sm"
              >
                <Utensils aria-hidden="true" className="size-3.5 shrink-0" />
                <span>{locality.name} Tiffins</span>
              </Link>
            </div>
          );
        })}
      </div>
    </section>
  );
}
