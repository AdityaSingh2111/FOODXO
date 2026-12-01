// src/features/discovery/kitchen-card.tsx
// Borderless tappable food-first kitchen card with photo scrim pricing, FSSAI Verified shield, and Weekly Menu sheet.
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
  CardDescription,
  CardTitle,
  LinkPendingOverlay,
  StatusIndicator,
} from "@/components/ui";
import { resolveKitchenPhotoUrl } from "@/config/meal-photos";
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
  readonly coverPhotoUrl?: string | null | undefined;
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
 * Borderless tappable discovery card elevating the entire surface as a link to `/kitchens/[slug]`,
 * with bottom scrim tiffin pricing, `FSSAI Verified` shield, and a 44px+ `Weekly Menu` trigger.
 */
export function KitchenCard({ kitchen, matchedDishLabel }: KitchenCardProps) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  const resolvedPhotoUrl = resolveKitchenPhotoUrl(
    kitchen.coverPhotoUrl ?? kitchen.coverImageUrl,
    kitchen.slug
  );
  const showPhoto = !imageFailed;
  const dietaryList = kitchen.dietaryTypes ?? [];
  const showTiffinPill =
    Boolean(kitchen.hasTiffinPlans) &&
    typeof kitchen.lowestPerMealPaise === "number" &&
    kitchen.lowestPerMealPaise > 0;

  return (
    <>
      <Card
        data-testid="kitchen-card"
        className="bg-surface relative flex flex-col overflow-hidden rounded-[20px] border-0 shadow-sm transition-all duration-150 hover:shadow-md active:scale-[0.99] motion-reduce:transform-none motion-reduce:active:scale-100"
      >
        <div
          data-testid="kitchen-card-photo"
          className="from-primary-subtle via-surface-muted to-surface relative aspect-[16/10] w-full overflow-hidden bg-gradient-to-br"
        >
          {showPhoto ? (
            <Image
              unoptimized
              fill
              loading="eager"
              decoding="sync"
              src={resolvedPhotoUrl}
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

          {showTiffinPill && kitchen.lowestPerMealPaise ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] flex items-end bg-gradient-to-t from-black/65 via-black/20 to-transparent px-3 pt-8 pb-2.5">
              <span
                data-testid="kitchen-tiffin-pill"
                className="tabular-nums-currency inline-flex items-center rounded-[var(--badge-radius)] bg-black/65 px-2.5 py-0.5 text-xs font-semibold text-white"
              >
                Tiffins from {formatInrFromPaise(kitchen.lowestPerMealPaise)}/meal
              </span>
            </div>
          ) : null}
        </div>

        <div className="flex flex-1 flex-col space-y-2 p-4">
          <div className="flex items-start justify-between gap-2">
            <CardTitle className="min-w-0 truncate text-base sm:text-lg">
              <Link
                href={routes.public.kitchen(kitchen.slug)}
                className="focus-visible:outline-focus-ring rounded-[var(--radius-sm)] after:absolute after:inset-0 after:z-[1] focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {kitchen.displayName}
                <LinkPendingOverlay />
              </Link>
            </CardTitle>

            {kitchen.fssaiNumber ? (
              <span className="text-success inline-flex shrink-0 items-center gap-1 text-xs font-semibold">
                <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0" />
                <span>FSSAI Verified</span>
              </span>
            ) : null}
          </div>

          <div
            data-testid="kitchen-live-status-row"
            className="flex flex-wrap items-center gap-1.5"
          >
            <StatusIndicator
              label={kitchen.isAcceptingOrders ? "Open now" : "Paused"}
              tone={kitchen.isAcceptingOrders ? "success" : "neutral"}
            />
            {kitchen.isAcceptingOrders && kitchen.nextSlotLabel && kitchen.nextCutoffAt ? (
              <SlotCountdownBadge
                mealSlot={kitchen.nextSlotLabel}
                cutoffAt={kitchen.nextCutoffAt}
              />
            ) : null}
          </div>

          {kitchen.localityName ? (
            <p className="text-text-secondary flex items-center gap-1 text-xs font-medium">
              <MapPin aria-hidden="true" className="size-3 shrink-0" />
              <span className="truncate">{kitchen.localityName}</span>
            </p>
          ) : null}

          <CardDescription className="line-clamp-2 leading-relaxed">
            {kitchen.description}
          </CardDescription>

          {matchedDishLabel || kitchen.weeklyMenuPreview ? (
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
              {matchedDishLabel ? (
                <Badge variant="info" className="gap-1">
                  <Sparkles aria-hidden="true" className="size-3" />
                  <span>Serves: {matchedDishLabel}</span>
                </Badge>
              ) : (
                <span />
              )}

              {kitchen.weeklyMenuPreview ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  onClick={() => setPreviewOpen(true)}
                  className="text-primary bg-primary-subtle/75 hover:bg-primary-subtle relative z-[2] shrink-0 gap-1.5 rounded-[var(--badge-radius)] px-3"
                >
                  <CalendarDays aria-hidden="true" className="size-4" />
                  <span>Weekly Menu</span>
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </Card>

      {kitchen.weeklyMenuPreview ? (
        <WeeklyThaliPreviewSheet
          kitchenName={kitchen.displayName}
          kitchenSlug={kitchen.slug}
          preview={kitchen.weeklyMenuPreview}
          lowestPerMealPaise={kitchen.lowestPerMealPaise ?? null}
          coverPhotoUrl={kitchen.coverPhotoUrl ?? kitchen.coverImageUrl ?? null}
          open={previewOpen}
          onOpenChange={setPreviewOpen}
        />
      ) : null}
    </>
  );
}
