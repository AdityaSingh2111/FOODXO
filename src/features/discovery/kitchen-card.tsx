// src/features/discovery/kitchen-card.tsx
// Minimal Zomato-grade 3-line discovery card linking cleanly to /kitchens/[slug].
"use client";

import { ShieldCheck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import { CulinaryArtwork, DietaryMark, VerifiedChefBadge } from "@/components/patterns";
import { Card, CardTitle, LinkPendingOverlay } from "@/components/ui";
import { resolveKitchenPhotoUrl } from "@/config/meal-photos";
import { routes } from "@/config/routes";
import { SlotCountdownText } from "@/features/discovery/slot-countdown-badge";
import { cn } from "@/lib/utils/cn";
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
  readonly isVerifiedChef?: boolean | undefined;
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
  /** Marks above-the-fold cards as high-priority LCP images. */
  readonly priority?: boolean | undefined;
}

/**
 * Clean 3-line discovery card displaying unobstructed food photography, at most one top-left
 * diet pill, conditional bottom-left tiffin rate scrim, verified shield, and concise metadata.
 */
export function KitchenCard({ kitchen, matchedDishLabel, priority = false }: KitchenCardProps) {
  const [imageFailed, setImageFailed] = useState(false);

  const resolvedPhotoUrl = resolveKitchenPhotoUrl(
    kitchen.coverPhotoUrl ?? kitchen.coverImageUrl,
    kitchen.slug
  );
  const showPhoto = !imageFailed;
  const dietaryList = kitchen.dietaryTypes ?? [];
  const showTiffinScrim =
    Boolean(kitchen.hasTiffinPlans) &&
    typeof kitchen.lowestPerMealPaise === "number" &&
    kitchen.lowestPerMealPaise > 0;
  const formattedDistance =
    typeof kitchen.distanceKm === "number" && Number.isFinite(kitchen.distanceKm)
      ? `${kitchen.distanceKm.toFixed(1)} km`
      : null;
  const showCutoffCountdown = Boolean(
    kitchen.isAcceptingOrders && kitchen.nextSlotLabel && kitchen.nextCutoffAt
  );
  const showMetaLine = Boolean(kitchen.localityName || formattedDistance || showCutoffCountdown);
  const showTiffinFooter = Boolean(kitchen.hasTiffinPlans || kitchen.weeklyMenuPreview);

  return (
    <Card
      data-testid="kitchen-card"
      className="bg-surface ring-border-subtle/50 relative flex flex-col overflow-hidden rounded-[var(--card-radius)] border-0 shadow-[var(--shadow-sm)] ring-1 transition-all duration-150 hover:shadow-[var(--shadow-md)] active:scale-[0.99] motion-reduce:transform-none motion-reduce:active:scale-100"
    >
      <div
        data-testid="kitchen-card-photo"
        className="from-primary-subtle via-surface-muted to-surface relative aspect-[16/9] w-full overflow-hidden bg-gradient-to-br"
      >
        {showPhoto ? (
          <Image
            unoptimized
            fill
            priority={priority}
            {...(priority ? { fetchPriority: "high" as const } : {})}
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

        {kitchen.isPureVeg ? (
          <div className="relative z-[1] p-2.5">
            <span className="bg-surface/95 text-success inline-flex items-center gap-1 rounded-[var(--badge-radius)] px-2 py-0.5 text-[11px] font-semibold shadow-xs backdrop-blur-xs">
              <DietaryMark dietaryType="veg" showLabel={false} size="sm" />
              <span>Pure Veg</span>
            </span>
          </div>
        ) : dietaryList.length > 0 ? (
          <div className="relative z-[1] p-2.5">
            <span className="bg-surface/95 inline-flex items-center gap-1 rounded-[var(--badge-radius)] px-1.5 py-0.5 shadow-xs backdrop-blur-xs">
              {dietaryList.map((type) => (
                <DietaryMark key={type} dietaryType={type} showLabel={false} size="sm" />
              ))}
            </span>
          </div>
        ) : null}

        {showTiffinScrim && kitchen.lowestPerMealPaise ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] flex items-end bg-gradient-to-t from-black/75 via-black/35 to-transparent px-3 pt-8 pb-2.5">
            <span
              data-testid="kitchen-tiffin-pill"
              className="tabular-nums-currency inline-flex items-center rounded-[var(--badge-radius)] bg-black/65 px-2.5 py-0.5 text-xs font-semibold text-white"
            >
              Tiffins from {formatInrFromPaise(kitchen.lowestPerMealPaise)}/meal
            </span>
          </div>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col space-y-1.5 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <CardTitle className="text-text-primary min-w-0 truncate text-base font-bold">
              <Link
                href={routes.public.kitchen(kitchen.slug)}
                className="focus-visible:outline-focus-ring rounded-[var(--radius-sm)] after:absolute after:inset-0 after:z-[1] focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {kitchen.displayName}
                <LinkPendingOverlay />
              </Link>
            </CardTitle>

            {kitchen.fssaiNumber ? (
              <span
                role="img"
                aria-label="FSSAI verified"
                title="FSSAI verified"
                className="text-success inline-flex shrink-0 items-center"
              >
                <ShieldCheck aria-hidden="true" className="size-4" />
              </span>
            ) : null}
          </div>

          <span
            data-testid="kitchen-status-indicator"
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold",
              kitchen.isAcceptingOrders
                ? "text-success"
                : "bg-surface-muted text-text-secondary rounded-[var(--badge-radius)] px-2 py-0.5 font-medium"
            )}
          >
            {kitchen.isAcceptingOrders ? (
              <>
                <span aria-hidden="true" className="bg-success size-2 rounded-full" />
                <span>Open</span>
              </>
            ) : (
              <span>Paused</span>
            )}
          </span>
        </div>

        {showMetaLine ? (
          <p
            data-testid="kitchen-meta-line"
            className="text-text-secondary tabular-nums-currency truncate text-sm"
          >
            {kitchen.localityName ? <span>{kitchen.localityName}</span> : null}
            {kitchen.localityName && formattedDistance ? <span aria-hidden="true"> · </span> : null}
            {formattedDistance ? (
              <span data-testid="kitchen-distance-text">{formattedDistance}</span>
            ) : null}
            {(kitchen.localityName || formattedDistance) && showCutoffCountdown ? (
              <span aria-hidden="true"> · </span>
            ) : null}
            {showCutoffCountdown && kitchen.nextSlotLabel && kitchen.nextCutoffAt ? (
              <SlotCountdownText mealSlot={kitchen.nextSlotLabel} cutoffAt={kitchen.nextCutoffAt} />
            ) : null}
          </p>
        ) : null}

        {matchedDishLabel || showTiffinFooter || kitchen.isVerifiedChef ? (
          <div className="border-border-subtle/70 mt-auto flex items-center justify-between gap-2 border-t pt-2">
            {matchedDishLabel ? (
              <p className="text-text-primary min-w-0 flex-1 truncate text-xs font-medium">
                Popular: {matchedDishLabel}
              </p>
            ) : showTiffinFooter ? (
              <p className="text-primary min-w-0 flex-1 truncate text-xs font-semibold">
                Weekly Tiffins available →
              </p>
            ) : (
              <span />
            )}
            {kitchen.isVerifiedChef ? <VerifiedChefBadge size="sm" /> : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
