// src/app/kitchens/page.tsx
// Public home-kitchen directory supporting ?locality=<slug> filtering and FSSAI status visibility.
import { UtensilsCrossed } from "lucide-react";
import Link from "next/link";

import { Button, EmptyState } from "@/components/ui";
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
  }>;
}

/**
 * Public directory of approved kitchens with server-rendered locality filter pills.
 */
export default async function KitchensDirectoryPage({ searchParams }: KitchensPageProps) {
  const resolved = await searchParams;
  const localitySlug = readSingleQueryParam(resolved.locality)?.trim();

  let localities: Awaited<ReturnType<typeof listActiveLocalities>> = [];
  let kitchens: Awaited<ReturnType<typeof listPublicKitchens>> = [];

  try {
    localities = await listActiveLocalities();
    const matchedLocality = localitySlug
      ? localities.find((loc) => loc.slug === localitySlug)
      : undefined;

    kitchens =
      localitySlug && !matchedLocality ? [] : await listPublicKitchens(matchedLocality?.id);
  } catch {
    localities = [];
    kitchens = [];
  }

  const localityById = new Map(localities.map((loc) => [loc.id, loc.name] as const));

  return (
    <AuthenticatedMarketplaceShell>
      <header className="space-y-2">
        <h1 className="font-display text-text-primary text-2xl font-bold tracking-tight sm:text-3xl">
          Home kitchens directory
        </h1>
        <p className="text-text-secondary text-sm sm:text-base">
          Choose an approved neighbourhood kitchen to inspect today&apos;s published meal slots and
          order cut-off countdowns.
        </p>
      </header>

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

      <section aria-labelledby="kitchen-directory-results-heading">
        <h2 id="kitchen-directory-results-heading" className="sr-only">
          Matching home kitchens
        </h2>
        {kitchens.length === 0 ? (
          <EmptyState
            icon={<UtensilsCrossed className="size-5" />}
            title="No kitchens found"
            description={
              localitySlug
                ? "No approved kitchens matched that locality filter. Try viewing all active localities."
                : "No approved kitchens are currently published."
            }
            action={
              localitySlug ? (
                <Button asChild variant="outline" size="md">
                  <Link href={routes.public.kitchens}>Show all localities</Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {kitchens.map((kitchen) => (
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
