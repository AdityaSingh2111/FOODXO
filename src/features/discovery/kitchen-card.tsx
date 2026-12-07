// src/features/discovery/kitchen-card.tsx
// Server-rendered 3-line discovery card with client leaves only for photo fallback, heart toggle, and clock.
import { ShieldCheck, Star } from "lucide-react";
import Link from "next/link";

import { VerifiedChefBadge } from "@/components/patterns/verified-chef-badge";
import { Card, CardTitle } from "@/components/ui/card";
import { LinkPendingOverlay } from "@/components/ui/link-pending-indicator";
import { resolveKitchenPhotoUrl } from "@/config/meal-photos";
import { routes } from "@/config/routes";
import { KitchenCardPhoto } from "@/features/discovery/kitchen-card-photo";
import { SlotCountdownText } from "@/features/discovery/slot-countdown-badge";
import { cn } from "@/lib/utils/cn";

import type { DiscoveryKitchenSummary } from "@/lib/domain/kitchen-discovery";
import type { DietaryType } from "@/lib/validation/catalog.schema";

export interface PublicKitchenCardData {
  readonly id: string;
  readonly slug: string;
  readonly displayName: string;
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
  readonly hasWeeklyMenuPreview?: boolean | undefined;
  readonly lowestPerMealPaise?: number | null | undefined;
  readonly avgRating?: number | undefined;
  readonly reviewCount?: number | undefined;
  readonly reliabilityScore?: number | null | undefined;
}

/** Projects a full cached/discovery kitchen summary into strictly minimal `KitchenCard` props. */
export function toPublicKitchenCardData(kitchen: DiscoveryKitchenSummary): PublicKitchenCardData {
  return {
    id: kitchen.id,
    slug: kitchen.slug,
    displayName: kitchen.displayName,
    isAcceptingOrders: kitchen.isAcceptingOrders,
    fssaiNumber: kitchen.fssaiNumber,
    localityName: kitchen.localityName,
    distanceKm: kitchen.distanceKm,
    nextSlotLabel: kitchen.nextSlotLabel,
    nextCutoffAt: kitchen.nextCutoffAt,
    coverImageUrl: kitchen.coverImageUrl,
    isPureVeg: kitchen.isPureVeg,
    isVerifiedChef: kitchen.isVerifiedChef,
    dietaryTypes: kitchen.dietaryTypes,
    hasTiffinPlans: kitchen.hasTiffinPlans,
    hasWeeklyMenuPreview: Boolean(kitchen.weeklyMenuPreview),
    lowestPerMealPaise: kitchen.lowestPerMealPaise,
    avgRating: kitchen.avgRating,
    reviewCount: kitchen.reviewCount,
    reliabilityScore: kitchen.reliabilityScore,
  };
}

export interface KitchenCardProps {
  readonly kitchen: PublicKitchenCardData;
  readonly matchedDishLabel?: string | null | undefined;
  readonly priority?: boolean | undefined;
  readonly imageSizes?: string | undefined;
  readonly isFavorited?: boolean | undefined;
  readonly isAuthenticated?: boolean | undefined;
}

/** Clean 3-line discovery card with food photography, diet pill, rating/reliability & heart toggle. */
export function KitchenCard({
  kitchen,
  matchedDishLabel,
  priority = false,
  imageSizes,
  isFavorited,
  isAuthenticated = false,
}: KitchenCardProps) {
  const resolvedPhotoUrl = resolveKitchenPhotoUrl(
    kitchen.coverPhotoUrl ?? kitchen.coverImageUrl,
    kitchen.slug
  );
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
  const showTiffinFooter = Boolean(kitchen.hasTiffinPlans || kitchen.hasWeeklyMenuPreview);

  return (
    <Card
      data-testid="kitchen-card"
      className="bg-surface ring-border-subtle/50 relative flex flex-col overflow-hidden rounded-[var(--card-radius)] border-0 shadow-[var(--shadow-sm)] ring-1 transition-[box-shadow,transform] duration-150 hover:shadow-[var(--shadow-md)] active:scale-[0.99] motion-reduce:transform-none motion-reduce:active:scale-100"
    >
      <KitchenCardPhoto
        kitchenId={kitchen.id}
        displayName={kitchen.displayName}
        localityName={kitchen.localityName}
        photoUrl={resolvedPhotoUrl}
        priority={priority}
        sizes={imageSizes}
        isPureVeg={Boolean(kitchen.isPureVeg)}
        dietaryList={dietaryList}
        lowestPerMealPaise={kitchen.lowestPerMealPaise}
        showTiffinScrim={showTiffinScrim}
        isFavorited={isFavorited}
        isAuthenticated={isAuthenticated}
      />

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

          <div className="flex shrink-0 items-center gap-1.5">
            {kitchen.reviewCount && kitchen.reviewCount > 0 && kitchen.avgRating ? (
              <span className="bg-surface-muted text-text-primary tabular-nums-currency inline-flex items-center gap-0.5 rounded-[var(--badge-radius)] px-1.5 py-0.5 text-xs font-semibold">
                <Star aria-hidden="true" className="fill-primary text-primary size-3" />
                <span>{kitchen.avgRating.toFixed(1)}</span>
                <span className="text-text-secondary">({kitchen.reviewCount})</span>
              </span>
            ) : null}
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

        {matchedDishLabel ||
        showTiffinFooter ||
        kitchen.isVerifiedChef ||
        (kitchen.reliabilityScore != null && kitchen.reliabilityScore >= 80) ? (
          <div className="border-border-subtle/70 mt-auto flex items-center justify-between gap-2 border-t pt-2">
            {matchedDishLabel ? (
              <p className="text-text-primary min-w-0 flex-1 truncate text-xs font-medium">
                Popular: {matchedDishLabel}
              </p>
            ) : showTiffinFooter ? (
              <p className="text-primary min-w-0 flex-1 truncate text-xs font-semibold">
                Weekly Tiffins available →
              </p>
            ) : kitchen.reliabilityScore != null && kitchen.reliabilityScore >= 80 ? (
              <p className="text-success tabular-nums-currency min-w-0 flex-1 truncate text-xs font-medium">
                {Math.round(kitchen.reliabilityScore)}% Reliable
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
