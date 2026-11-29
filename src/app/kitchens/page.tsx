// src/app/kitchens/page.tsx
// Public home-kitchen directory supporting ?locality=<slug> and ?q=<query> filtering.
import { Search, UtensilsCrossed } from "lucide-react";
import Link from "next/link";

import { Button, EmptyState, Input } from "@/components/ui";
import { routes } from "@/config/routes";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { readSingleQueryParam } from "@/lib/auth/safe-redirect";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { listPublicKitchens } from "@/server/domains/kitchens/kitchens.service";
import { listActiveLocalities } from "@/server/domains/localities/localities.service";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Home kitchens directory",
  description: "Browse verified neighbourhood home kitchens, FSSAI credentials, and daily menus.",
  canonicalPath: routes.public.kitchens,
});

interface KitchensPageProps {
  searchParams: Promise<{
    locality?: string | string[] | undefined;
    q?: string | string[] | undefined;
  }>;
}

/**
 * Public directory of approved kitchens with locality filter pills and keyword search.
 */
export default async function KitchensDirectoryPage({ searchParams }: KitchensPageProps) {
  const resolved = await searchParams;
  const localitySlug = readSingleQueryParam(resolved.locality)?.trim();
  const searchQuery = readSingleQueryParam(resolved.q)?.trim() ?? "";

  let localities: Awaited<ReturnType<typeof listActiveLocalities>> = [];
  let kitchens: Awaited<ReturnType<typeof listPublicKitchens>> = [];
  let matchedLocality: Awaited<ReturnType<typeof listActiveLocalities>>[number] | undefined;

  try {
    localities = await listActiveLocalities();
    matchedLocality = localitySlug
      ? localities.find((loc) => loc.slug === localitySlug)
      : undefined;

    kitchens =
      localitySlug && !matchedLocality ? [] : await listPublicKitchens(matchedLocality?.id);
  } catch {
    localities = [];
    kitchens = [];
  }

  const normalizedQuery = searchQuery.toLowerCase();
  const filteredKitchens = normalizedQuery
    ? kitchens.filter(
        (kitchen) =>
          kitchen.display_name.toLowerCase().includes(normalizedQuery) ||
          kitchen.description.toLowerCase().includes(normalizedQuery)
      )
    : kitchens;

  const localityById = new Map(localities.map((loc) => [loc.id, loc.name] as const));

  return (
    <AuthenticatedMarketplaceShell activeLocalitySlug={matchedLocality?.slug}>
      <header className="space-y-3">
        <h1 className="font-display text-text-primary text-[length:var(--text-editorial)] leading-[var(--text-editorial--line-height)] font-bold tracking-[var(--text-editorial--letter-spacing)]">
          Home kitchens directory
        </h1>
        <p className="text-text-secondary max-w-3xl text-sm leading-relaxed sm:text-base">
          Choose an approved neighbourhood kitchen to inspect today&apos;s published meal slots and
          order cut-off countdowns.
        </p>
      </header>

      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        {localities.length > 0 ? (
          <nav aria-label="Filter kitchens by locality" className="flex flex-wrap gap-2">
            <Button asChild variant={!localitySlug ? "primary" : "outline"} size="md">
              <Link href={routes.public.kitchens}>All localities</Link>
            </Button>
            {localities.map((loc) => (
              <Button
                key={loc.id}
                asChild
                variant={localitySlug === loc.slug ? "primary" : "outline"}
                size="md"
              >
                <Link href={`${routes.public.kitchens}?locality=${encodeURIComponent(loc.slug)}`}>
                  {loc.name}
                </Link>
              </Button>
            ))}
          </nav>
        ) : null}

        <form
          id="kitchen-search"
          action={routes.public.kitchens}
          method="get"
          className="flex w-full items-center gap-2 md:max-w-sm"
        >
          {matchedLocality ? (
            <input type="hidden" name="locality" value={matchedLocality.slug} />
          ) : null}
          <label htmlFor="kitchen-search-input" className="sr-only">
            Search home kitchens
          </label>
          <Input
            id="kitchen-search-input"
            name="q"
            type="search"
            defaultValue={searchQuery}
            placeholder="Search kitchens or dishes..."
          />
          <Button type="submit" variant="secondary" size="md" className="shrink-0">
            <Search aria-hidden="true" className="size-4" />
            <span>Search</span>
          </Button>
        </form>
      </div>

      <section aria-labelledby="kitchen-directory-results-heading">
        <h2 id="kitchen-directory-results-heading" className="sr-only">
          Matching home kitchens
        </h2>
        {filteredKitchens.length === 0 ? (
          <EmptyState
            icon={<UtensilsCrossed className="size-5" />}
            title="No kitchens found"
            description={
              localitySlug || searchQuery
                ? "No approved kitchens matched your current search or locality filter. Try viewing all active localities."
                : "No approved kitchens are currently published."
            }
            action={
              localitySlug || searchQuery ? (
                <Button asChild variant="outline" size="md">
                  <Link href={routes.public.kitchens}>Show all kitchens</Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredKitchens.map((kitchen) => (
              <KitchenCard
                key={kitchen.id}
                kitchen={{
                  id: kitchen.id,
                  slug: kitchen.slug,
                  displayName: kitchen.display_name,
                  description: kitchen.description,
                  isAcceptingOrders: kitchen.is_accepting_orders,
                  fssaiNumber: kitchen.fssai_number,
                  localityName: localityById.get(kitchen.locality_id),
                }}
              />
            ))}
          </div>
        )}
      </section>
    </AuthenticatedMarketplaceShell>
  );
}
