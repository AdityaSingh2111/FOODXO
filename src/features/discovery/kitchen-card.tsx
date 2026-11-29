// src/features/discovery/kitchen-card.tsx
// Editorial kitchen discovery card with CulinaryArtwork banner, FSSAI badge, locality pill, and CTA.
import { MapPin, Navigation, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { CulinaryArtwork } from "@/components/patterns";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  StatusIndicator,
} from "@/components/ui";
import { routes } from "@/config/routes";
import { SlotCountdownBadge } from "@/features/discovery/slot-countdown-badge";
import { formatDistanceKm } from "@/lib/location/location-cookie";

export interface PublicKitchenCardData {
  readonly id: string;
  readonly slug: string;
  readonly displayName: string;
  readonly description: string;
  readonly isAcceptingOrders: boolean;
  readonly fssaiNumber: string | null;
  readonly localityName?: string | undefined;
  readonly distanceKm?: number | null | undefined;
  readonly nextSlotLabel?: string | null | undefined;
  readonly nextCutoffAt?: string | null | undefined;
}

export interface KitchenCardProps {
  /** Approved kitchen summary row. */
  kitchen: PublicKitchenCardData;
}

/**
 * Displays an approved neighbourhood kitchen with bespoke CulinaryArtwork banner,
 * FSSAI credential badge, availability indicator, and 44px+ menu CTA.
 */
export function KitchenCard({ kitchen }: KitchenCardProps) {
  return (
    <Card className="hover:border-border-control/70 flex flex-col justify-between overflow-hidden transition-shadow duration-[var(--duration-fast)] hover:shadow-md">
      <div className="from-primary-subtle via-surface-muted to-surface border-border-subtle relative aspect-[16/9] w-full overflow-hidden border-b bg-gradient-to-br p-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 py-2 opacity-85"
        >
          <CulinaryArtwork variant="kitchen-banner" />
        </div>

        <div className="relative z-[1] flex h-full flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {kitchen.localityName ? (
                <Badge variant="neutral" className="bg-surface-overlay/90 gap-1">
                  <MapPin aria-hidden="true" className="size-3" />
                  <span>{kitchen.localityName}</span>
                </Badge>
              ) : null}
              {typeof kitchen.distanceKm === "number" && Number.isFinite(kitchen.distanceKm) ? (
                <Badge
                  variant="accent"
                  data-testid="kitchen-distance-badge"
                  className="bg-surface-overlay/95 gap-1 tabular-nums"
                >
                  <Navigation aria-hidden="true" className="size-3" />
                  <span>{formatDistanceKm(kitchen.distanceKm)}</span>
                </Badge>
              ) : null}
            </div>
            <span className="bg-surface-overlay/90 border-border-subtle rounded-[var(--badge-radius)] border px-2 py-0.5">
              <StatusIndicator
                label={kitchen.isAcceptingOrders ? "Accepting orders" : "Paused"}
                tone={kitchen.isAcceptingOrders ? "success" : "neutral"}
              />
            </span>
          </div>

          {kitchen.fssaiNumber ? (
            <div>
              <Badge variant="success" className="bg-surface-overlay/95 gap-1.5">
                <ShieldCheck aria-hidden="true" className="size-3.5" />
                <span>FSSAI verified</span>
              </Badge>
            </div>
          ) : null}
        </div>
      </div>

      <CardHeader className="gap-1.5 pb-2">
        <CardTitle className="truncate">{kitchen.displayName}</CardTitle>
        <CardDescription className="line-clamp-3 leading-relaxed">
          {kitchen.description}
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-wrap items-center justify-between gap-2 pt-0">
        {kitchen.isAcceptingOrders && kitchen.nextSlotLabel && kitchen.nextCutoffAt ? (
          <SlotCountdownBadge mealSlot={kitchen.nextSlotLabel} cutoffAt={kitchen.nextCutoffAt} />
        ) : null}
        {kitchen.fssaiNumber ? (
          <p className="tabular-nums-currency text-text-tertiary text-xs">
            FSSAI Reg: {kitchen.fssaiNumber}
          </p>
        ) : null}
      </CardContent>

      <CardFooter className="border-border-subtle bg-surface border-t pt-3">
        <Button asChild size="md" className="w-full">
          <Link href={routes.public.kitchen(kitchen.slug)}>View Menu &amp; Meal Slots</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}
