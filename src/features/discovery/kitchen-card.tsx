// src/features/discovery/kitchen-card.tsx
// Photo-first kitchen card with CSP-safe R2 image / CulinaryArtwork fallback, dietary marks,
// tiffin pricing pill, dish-match highlight, and Weekly Menu preview trigger.
"use client";

import { CalendarDays, MapPin, Navigation, ShieldCheck, Sparkles } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import { CulinaryArtwork, DietaryMark } from "@/components/patterns";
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
import { WeeklyThaliPreviewSheet } from "@/features/subscriptions/weekly-thali-preview-sheet";
import { formatDistanceKm } from "@/lib/location/location-cookie";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { TiffinMealSlot, TiffinServiceDays, WeeklyMenu } from "@/lib/validation";
import type { DietaryType } from "@/lib/validation/catalog.schema";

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
  readonly coverImageUrl?: string | null | undefined;
  readonly isPureVeg?: boolean | undefined;
  readonly dietaryTypes?: readonly DietaryType[] | undefined;
  readonly hasTiffinPlans?: boolean | undefined;
  readonly lowestPerMealPaise?: number | null | undefined;
  readonly weeklyMenuPreview?:
    | {
        readonly planName: string;
        readonly mealSlot: TiffinMealSlot;
        readonly serviceDays?: TiffinServiceDays | undefined;
        readonly menu: WeeklyMenu;
      }
    | null
    | undefined;
}

export interface KitchenCardProps {
  /** Enriched approved kitchen summary. */
  readonly kitchen: PublicKitchenCardData;
  /** Matched dish name highlighted when a keyword search hits a menu dish. */
  readonly matchedDishLabel?: string | null | undefined;
}

/**
 * Photo-first discovery card with FSSAI badge, dietary classification, starting tiffin price pill,
 * optional matched-dish pill, and 44px+ touch-target actions.
 */
export function KitchenCard({ kitchen, matchedDishLabel }: KitchenCardProps) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  const showPhoto = Boolean(kitchen.coverImageUrl) && !imageFailed;
  const dietaryList = kitchen.dietaryTypes ?? [];
  const showTiffinPill =
    Boolean(kitchen.hasTiffinPlans) &&
    typeof kitchen.lowestPerMealPaise === "number" &&
    kitchen.lowestPerMealPaise > 0;

  return (
    <>
      <Card
        data-testid="kitchen-card"
        className="hover:border-border-control/70 flex flex-col justify-between overflow-hidden transition-shadow duration-[var(--duration-fast)] hover:shadow-md"
      >
        <div
          data-testid="kitchen-card-photo"
          className="from-primary-subtle via-surface-muted to-surface border-border-subtle relative aspect-[16/10] w-full overflow-hidden border-b bg-gradient-to-br"
        >
          {showPhoto && kitchen.coverImageUrl ? (
            <Image
              unoptimized
              fill
              loading="eager"
              decoding="sync"
              src={kitchen.coverImageUrl}
              alt={`${kitchen.displayName} homestyle kitchen`}
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
              className="object-cover"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 py-3 opacity-90"
            >
              <CulinaryArtwork variant="kitchen-banner" />
            </div>
          )}

          <div className="relative z-[1] flex items-start justify-between gap-2 p-3">
            <div>
              {kitchen.isPureVeg ? (
                <Badge variant="success" className="bg-surface-overlay/95 gap-1.5 shadow-xs">
                  <DietaryMark dietaryType="veg" showLabel={false} size="sm" />
                  <span>Pure Veg</span>
                </Badge>
              ) : dietaryList.length > 0 ? (
                <span className="bg-surface-overlay/95 border-border-subtle inline-flex items-center gap-1.5 rounded-[var(--badge-radius)] border px-2 py-0.5 shadow-xs">
                  {dietaryList.map((type) => (
                    <DietaryMark
                      key={type}
                      dietaryType={type}
                      showLabel={dietaryList.length === 1}
                      size="sm"
                    />
                  ))}
                </span>
              ) : null}
            </div>

            {typeof kitchen.distanceKm === "number" && Number.isFinite(kitchen.distanceKm) ? (
              <Badge
                variant="accent"
                data-testid="kitchen-distance-badge"
                className="bg-surface-overlay/95 gap-1 tabular-nums shadow-xs"
              >
                <Navigation aria-hidden="true" className="size-3" />
                <span>{formatDistanceKm(kitchen.distanceKm)}</span>
              </Badge>
            ) : null}
          </div>
        </div>

        <CardHeader className="gap-2 pb-2">
          <div
            data-testid="kitchen-live-status-row"
            className="flex flex-wrap items-center gap-1.5"
          >
            <StatusIndicator
              label={kitchen.isAcceptingOrders ? "Accepting orders" : "Paused"}
              tone={kitchen.isAcceptingOrders ? "success" : "neutral"}
            />
            {kitchen.isAcceptingOrders && kitchen.nextSlotLabel && kitchen.nextCutoffAt ? (
              <SlotCountdownBadge
                mealSlot={kitchen.nextSlotLabel}
                cutoffAt={kitchen.nextCutoffAt}
              />
            ) : null}
          </div>
          <CardTitle className="truncate">{kitchen.displayName}</CardTitle>
          {kitchen.localityName ? (
            <p className="text-text-secondary flex items-center gap-1 text-xs font-medium">
              <MapPin aria-hidden="true" className="size-3 shrink-0" />
              <span className="truncate">{kitchen.localityName}</span>
            </p>
          ) : null}
          {showTiffinPill || matchedDishLabel ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {showTiffinPill && kitchen.lowestPerMealPaise ? (
                <Badge
                  variant="accent"
                  data-testid="kitchen-tiffin-pill"
                  className="tabular-nums-currency"
                >
                  Tiffins from {formatInrFromPaise(kitchen.lowestPerMealPaise)}/meal
                </Badge>
              ) : null}
              {matchedDishLabel ? (
                <Badge variant="info" className="gap-1">
                  <Sparkles aria-hidden="true" className="size-3" />
                  <span>Serves: {matchedDishLabel}</span>
                </Badge>
              ) : null}
            </div>
          ) : null}
          <CardDescription className="line-clamp-3 leading-relaxed">
            {kitchen.description}
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-0">
          {kitchen.fssaiNumber ? (
            <p className="tabular-nums-currency text-text-tertiary flex items-center gap-1 text-xs">
              <ShieldCheck aria-hidden="true" className="text-success size-3.5 shrink-0" />
              <span>FSSAI Reg: {kitchen.fssaiNumber}</span>
            </p>
          ) : null}
        </CardContent>

        <CardFooter className="border-border-subtle bg-surface flex flex-col gap-2 border-t pt-3">
          {kitchen.weeklyMenuPreview ? (
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => setPreviewOpen(true)}
              className="w-full"
            >
              <CalendarDays aria-hidden="true" className="size-4" />
              <span>Weekly Menu</span>
            </Button>
          ) : null}
          <Button asChild size="md" className="w-full">
            <Link href={routes.public.kitchen(kitchen.slug)}>View Menu &amp; Meal Slots</Link>
          </Button>
        </CardFooter>
      </Card>

      {kitchen.weeklyMenuPreview ? (
        <WeeklyThaliPreviewSheet
          kitchenName={kitchen.displayName}
          kitchenSlug={kitchen.slug}
          preview={kitchen.weeklyMenuPreview}
          lowestPerMealPaise={kitchen.lowestPerMealPaise ?? null}
          open={previewOpen}
          onOpenChange={setPreviewOpen}
        />
      ) : null}
    </>
  );
}
