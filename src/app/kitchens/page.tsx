// src/app/kitchens/page.tsx
// Public home-kitchen directory supporting ?locality=<slug>, ?q=<query>, and ?accepting=1 filters.
import { UtensilsCrossed } from "lucide-react";
import Link from "next/link";

import { Button, EmptyState } from "@/components/ui";
import { routes } from "@/config/routes";
import { KitchenCard } from "@/features/discovery/kitchen-card";
import { KitchenDirectoryFilters } from "@/features/discovery/kitchen-directory-filters";
import { AuthenticatedMarketplaceShell } from "@/features/navigation/with-marketplace-shell";
import { readSingleQueryParam } from "@/lib/auth/safe-redirect";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { listPublicKitchenNextSlots } from "@/server/domains/catalog/catalog.service";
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
    accepting?: string | string[] | undefined;
  }>;
}

/**
 * Public directory of approved kitchens with locality pills, open-now filter, and search.
 */
export default async function KitchensDirectoryPage({ searchParams }: KitchensPageProps) {
  const resolved = await searchParams;
  const localitySlug = readSingleQueryParam(resolved.locality)?.trim() || null;
  const searchQuery = readSingleQueryParam(resolved.q)?.trim() ?? "";
  const acceptingOnly = readSingleQueryParam(resolved.accepting) === "1";

  let localities: Awaited<ReturnType<typeof listActiveLocalities>> = [];
  let kitchens: Awaited<ReturnType<typeof listPublicKitchens>> = [];
  let matchedLocality: Awaited<ReturnType<typeof listActiveLocalities>>[number] | undefined;
  let nextSlots: Awaited<ReturnType<typeof listPublicKitchenNextSlots>> = {};

  try {
    localities = await listActiveLocalities();
    matchedLocality = localitySlug
      ? localities.find((loc) => loc.slug === localitySlug)
      : undefined;

    kitchens =
      localitySlug && !matchedLocality ? [] : await listPublicKitchens(matchedLocality?.id);
    nextSlots = await listPublicKitchenNextSlots(kitchens.map((k) => k.id)).catch(() => ({}));
  } catch {
    localities = [];
    kitchens = [];
    nextSlots = {};
  }

  const normalizedQuery = searchQuery.toLowerCase();
  const filteredKitchens = kitchens.filter((kitchen) => {
    if (acceptingOnly && !kitchen.is_accepting_orders) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    return (
      kitchen.display_name.toLowerCase().includes(normalizedQuery) ||
      kitchen.description.toLowerCase().includes(normalizedQuery)
    );
  });

  const localityById = new Map(localities.map((loc) => [loc.id, loc.name] as const));
  const hasFilters = Boolean(localitySlug || searchQuery || acceptingOnly);

  return (
    <AuthenticatedMarketplaceShell activeLocalitySlug={matchedLocality?.slug}>
      <header className="space-y-2">
        <h1 className="font-display text-text-primary text-[length:var(--text-editorial)] leading-[var(--text-editorial--line-height)] font-bold tracking-[var(--text-editorial--letter-spacing)]">
          Home kitchens directory
        </h1>
        <p className="text-text-secondary max-w-2xl text-sm leading-relaxed sm:text-base">
          Pick a verified kitchen near you and order fresh slots before cut-off.
        </p>
      </header>

      <KitchenDirectoryFilters
        localities={localities.map((loc) => ({ id: loc.id, slug: loc.slug, name: loc.name }))}
        activeLocalitySlug={matchedLocality?.slug ?? null}
        searchQuery={searchQuery}
        acceptingOnly={acceptingOnly}
        matchedCount={filteredKitchens.length}
      />

      <section aria-labelledby="kitchen-directory-results-heading">
        <h2 id="kitchen-directory-results-heading" className="sr-only">
          Matching home kitchens
        </h2>
        {filteredKitchens.length === 0 ? (
          <EmptyState
            icon={<UtensilsCrossed className="size-5" />}
            title="No kitchens found"
            description={
              hasFilters
                ? "No approved kitchens matched your current search or filters."
                : "No approved kitchens are currently published."
            }
            action={
              hasFilters ? (
                <Button asChild variant="outline" size="md">
                  <Link href={routes.public.kitchens}>Reset All Filters</Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredKitchens.map((kitchen) => {
              const nextSlot = nextSlots[kitchen.id];
              return (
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
                    nextSlotLabel: nextSlot?.mealSlot ?? null,
                    nextCutoffAt: nextSlot?.orderCutoffAt ?? null,
                  }}
                />
              );
            })}
          </div>
        )}
      </section>
    </AuthenticatedMarketplaceShell>
  );
}
