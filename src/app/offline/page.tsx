// src/app/offline/page.tsx
// Non-indexed PWA offline fallback view served when navigation fails without network access.
import { WifiOff } from "lucide-react";
import Link from "next/link";

import { BrandLogo } from "@/components/brand/brand-logo";
import { Button, Card, CardContent, EmptyState } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { OfflineRetryButton } from "@/features/pwa/offline-retry-button";
import { buildPageMetadata } from "@/lib/seo/metadata";

import type { Metadata } from "next";

export const metadata: Metadata = buildPageMetadata({
  title: "You're Offline",
  description: `Reconnect to the internet to browse live ${brandConfig.name} home kitchen menus and order status.`,
  canonicalPath: routes.public.offline,
  noIndex: true,
});

/**
 * Mobile-first offline fallback route (`/offline`) rendered via cached service worker shell.
 */
export default function OfflinePage() {
  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-[75vh] w-full max-w-lg flex-col items-center justify-center gap-6 px-4 py-12"
    >
      <BrandLogo variant="full" size="md" showTagline />

      <Card className="w-full">
        <CardContent className="p-6">
          <h1 className="font-display text-text-primary mb-2 text-center text-xl font-bold tracking-tight">
            You&apos;re Offline
          </h1>
          <h2 className="sr-only">Connection recovery options</h2>
          <EmptyState
            icon={<WifiOff aria-hidden="true" className="size-6" />}
            title="Network connection unavailable"
            description={`${brandConfig.name} menus, portion counts, and manual UPI payment status require a live connection. Reconnect and tap Try Again.`}
            action={
              <div className="flex flex-wrap items-center justify-center gap-3">
                <OfflineRetryButton />
                <Button asChild variant="outline" size="md">
                  <Link href={routes.public.home}>Home Page</Link>
                </Button>
              </div>
            }
          />
        </CardContent>
      </Card>
    </main>
  );
}
