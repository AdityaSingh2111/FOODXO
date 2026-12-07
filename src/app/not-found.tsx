// src/app/not-found.tsx
// Root App Router 404 boundary featuring BrandLogo and clear discovery recovery CTAs.
import { UtensilsCrossed } from "lucide-react";
import Link from "next/link";

import { BrandLogo } from "@/components/brand/brand-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";

/**
 * Renders a branded, mobile-first 404 recovery view when a route or kitchen slug does not exist.
 */
export default function NotFoundPage() {
  return (
    <main
      id="main-content"
      className="bg-bg mx-auto flex min-h-[80vh] w-full max-w-lg flex-col items-center justify-center gap-6 px-4 py-12"
    >
      <Link
        href={routes.public.home}
        aria-label={brandConfig.name}
        className="focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] items-center rounded-[var(--radius-md)] focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <BrandLogo variant="full" size="md" showTagline decorative />
      </Link>

      <Card className="w-full">
        <CardContent className="p-6">
          <h1 className="font-display text-text-primary mb-2 text-center text-xl font-bold tracking-tight">
            Page not found
          </h1>
          <h2 className="sr-only">Navigation recovery options</h2>
          <EmptyState
            icon={<UtensilsCrossed aria-hidden="true" className="size-5" />}
            title="We couldn't find that page"
            description={`The link may have moved, or the kitchen page is no longer active on ${brandConfig.name}.`}
            action={
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button asChild size="md">
                  <Link href={routes.public.kitchens}>Browse kitchens</Link>
                </Button>
                <Button asChild variant="outline" size="md">
                  <Link href={routes.public.home}>Home page</Link>
                </Button>
              </div>
            }
          />
        </CardContent>
      </Card>
    </main>
  );
}
