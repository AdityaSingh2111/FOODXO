// src/features/discovery/kitchen-cover-header.tsx
// Compact storefront culinary cover photo overlay and single-line summary strip with KitchenInfoSheet trigger.
import { ArrowLeft, ShieldCheck, Star } from "lucide-react";
import Link from "next/link";

import { FoodImageWithFallback, VerifiedChefBadge } from "@/components/patterns";
import { LinkPendingSpinner } from "@/components/ui";
import { routes } from "@/config/routes";
import { FavoriteKitchenButton } from "@/features/discovery/favorite-kitchen-button";
import { KitchenInfoSheet } from "@/features/discovery/kitchen-info-sheet";
import { ShareKitchenButton } from "@/features/discovery/share-kitchen-button";

export interface KitchenCoverHeaderProps {
  readonly kitchenId?: string | undefined;
  readonly isAuthenticated?: boolean | undefined;
  readonly isFavorited?: boolean | undefined;
  readonly kitchenName: string;
  readonly kitchenSlug: string;
  readonly description: string;
  readonly isAcceptingOrders: boolean;
  readonly isPureVeg: boolean;
  readonly isVerifiedChef?: boolean | undefined;
  readonly fssaiNumber: string | null;
  readonly localityName?: string | undefined;
  readonly distanceKm?: number | null | undefined;
  readonly avgRating?: number | undefined;
  readonly reviewCount?: number | undefined;
  readonly reliabilityScore?: number | null | undefined;
  readonly coverPhotoUrl: string;
  readonly kitchenPhotoUrl?: string | null | undefined;
  readonly baseUrl: string;
}

/**
 * Compact culinary cover banner (`128px` on mobile) paired with a tight elevated card showing
 * kitchen title, Open/Paused status, ratings/reliability, locality/FSSAI strip, and sheet trigger.
 */
export function KitchenCoverHeader({
  kitchenId,
  isAuthenticated = false,
  isFavorited = false,
  kitchenName,
  kitchenSlug,
  description,
  isAcceptingOrders,
  isPureVeg,
  isVerifiedChef = false,
  fssaiNumber,
  localityName,
  distanceKm = null,
  avgRating = 0,
  reviewCount = 0,
  reliabilityScore = null,
  coverPhotoUrl,
  kitchenPhotoUrl = null,
  baseUrl,
}: KitchenCoverHeaderProps) {
  return (
    <div className="space-y-2 sm:space-y-3">
      <div className="relative h-32 overflow-hidden rounded-[var(--card-radius)] bg-stone-950 shadow-[var(--shadow-sm)] sm:h-48">
        <FoodImageWithFallback
          priority
          fetchPriority="high"
          decoding="sync"
          src={coverPhotoUrl}
          alt={`${kitchenName} homestyle kitchen`}
          sizes="(max-width: 1024px) 100vw, 1280px"
          fallbackVariant="kitchen-banner"
          fallbackClassName="from-primary-subtle via-surface-muted to-surface bg-gradient-to-br px-6 py-3"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-stone-950/75 via-stone-950/25 to-stone-950/45"
        />
        <div className="relative z-[1] flex items-center justify-between p-2.5 sm:p-4">
          <Link
            href={routes.public.kitchens}
            aria-label="Back to kitchens"
            className="focus-visible:outline-focus-ring inline-flex size-[var(--control-hit-size)] items-center justify-center rounded-full bg-stone-950/65 text-white backdrop-blur-sm transition-colors hover:bg-stone-950/85 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            <LinkPendingSpinner />
          </Link>
          <div className="flex items-center gap-2">
            {kitchenId ? (
              <FavoriteKitchenButton
                kitchenId={kitchenId}
                initialFavorited={isFavorited}
                isAuthenticated={isAuthenticated}
                compactOverlay
              />
            ) : null}
            <ShareKitchenButton
              kitchenName={kitchenName}
              kitchenSlug={kitchenSlug}
              baseUrl={baseUrl}
              iconOnly
              className="size-[var(--control-hit-size)] rounded-full bg-stone-950/65 px-0 text-white backdrop-blur-sm hover:bg-stone-950/85 hover:text-white"
            />
          </div>
        </div>
      </div>

      <header className="bg-surface ring-border-subtle/60 space-y-1.5 rounded-[var(--card-radius)] px-3 py-2.5 shadow-[var(--shadow-sm)] ring-1 sm:space-y-2 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <h1 className="font-display text-text-primary min-w-0 truncate text-lg font-bold tracking-tight sm:text-2xl">
              {kitchenName}
            </h1>
            {isVerifiedChef ? <VerifiedChefBadge size="md" /> : null}
            {reviewCount > 0 && avgRating > 0 ? (
              <span className="bg-surface-muted text-text-primary tabular-nums-currency inline-flex items-center gap-1 rounded-[var(--badge-radius)] px-2 py-0.5 text-xs font-semibold">
                <Star aria-hidden="true" className="fill-primary text-primary size-3.5" />
                <span>
                  {avgRating.toFixed(1)} ({reviewCount})
                </span>
              </span>
            ) : null}
            {reliabilityScore !== null && reliabilityScore >= 80 ? (
              <span className="bg-success-bg text-success tabular-nums-currency rounded-[var(--badge-radius)] px-2 py-0.5 text-xs font-semibold">
                {Math.round(reliabilityScore)}% Reliable
              </span>
            ) : null}
          </div>
          <span
            className={
              isAcceptingOrders
                ? "text-success inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold"
                : "bg-surface-muted text-text-secondary inline-flex shrink-0 items-center rounded-[var(--badge-radius)] px-2.5 py-0.5 text-xs font-medium"
            }
          >
            {isAcceptingOrders ? (
              <>
                <span aria-hidden="true" className="bg-success size-2 rounded-full" />
                <span>Open</span>
              </>
            ) : (
              <span>Paused</span>
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <p className="text-text-secondary tabular-nums-currency flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs font-medium sm:text-sm">
            {localityName ? <span>{localityName}</span> : null}
            {localityName && distanceKm !== null ? <span aria-hidden="true">·</span> : null}
            {distanceKm !== null ? <span>{distanceKm.toFixed(1)} km</span> : null}
            {(localityName || distanceKm !== null) && isPureVeg ? (
              <span aria-hidden="true">·</span>
            ) : null}
            {isPureVeg ? <span className="text-success font-semibold">Pure Veg</span> : null}
            {(localityName || distanceKm !== null || isPureVeg) && fssaiNumber ? (
              <span aria-hidden="true">·</span>
            ) : null}
            {fssaiNumber ? (
              <span className="text-success inline-flex items-center gap-1 font-semibold">
                <ShieldCheck aria-hidden="true" className="size-3.5" />
                <span>FSSAI Verified</span>
              </span>
            ) : null}
          </p>

          <KitchenInfoSheet
            kitchenName={kitchenName}
            description={description}
            isAcceptingOrders={isAcceptingOrders}
            isPureVeg={isPureVeg}
            isVerifiedChef={isVerifiedChef}
            fssaiNumber={fssaiNumber}
            localityName={localityName}
            distanceKm={distanceKm}
            kitchenPhotoUrl={kitchenPhotoUrl}
          />
        </div>
      </header>
    </div>
  );
}
