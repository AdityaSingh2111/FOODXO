// src/features/discovery/kitchen-cover-header.tsx
// Compact storefront culinary cover photo overlay and single-line metadata summary card.
import { ArrowLeft, ShieldCheck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { LinkPendingSpinner } from "@/components/ui";
import { routes } from "@/config/routes";
import { ShareKitchenButton } from "@/features/discovery/share-kitchen-button";

export interface KitchenCoverHeaderProps {
  readonly kitchenName: string;
  readonly kitchenSlug: string;
  readonly description: string;
  readonly isAcceptingOrders: boolean;
  readonly isPureVeg: boolean;
  readonly fssaiNumber: string | null;
  readonly localityName?: string | undefined;
  readonly distanceKm?: number | null | undefined;
  readonly coverPhotoUrl: string;
  readonly baseUrl: string;
}

/**
 * Culinary cover banner with circular Back/Share overlays paired with a tight elevated card
 * surfacing kitchen status, locality, distance, FSSAI trust, and a collapsible license disclosure.
 */
export function KitchenCoverHeader({
  kitchenName,
  kitchenSlug,
  description,
  isAcceptingOrders,
  isPureVeg,
  fssaiNumber,
  localityName,
  distanceKm = null,
  coverPhotoUrl,
  baseUrl,
}: KitchenCoverHeaderProps) {
  return (
    <div className="space-y-3">
      <div className="relative h-36 overflow-hidden rounded-[var(--card-radius)] bg-stone-950 shadow-[var(--shadow-sm)] sm:h-48">
        <Image
          unoptimized
          priority
          fill
          decoding="sync"
          src={coverPhotoUrl}
          alt={`${kitchenName} homestyle kitchen`}
          sizes="(max-width: 1024px) 100vw, 1280px"
          className="object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-stone-950/75 via-stone-950/25 to-stone-950/45"
        />
        <div className="relative z-[1] flex items-center justify-between p-3 sm:p-4">
          <Link
            href={routes.public.kitchens}
            aria-label="Back to kitchens"
            className="focus-visible:outline-focus-ring inline-flex size-[var(--control-hit-size)] items-center justify-center rounded-full bg-stone-950/65 text-white backdrop-blur-sm transition-colors hover:bg-stone-950/85 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            <LinkPendingSpinner />
          </Link>
          <ShareKitchenButton
            kitchenName={kitchenName}
            kitchenSlug={kitchenSlug}
            baseUrl={baseUrl}
            iconOnly
            className="size-[var(--control-hit-size)] rounded-full bg-stone-950/65 px-0 text-white backdrop-blur-sm hover:bg-stone-950/85 hover:text-white"
          />
        </div>
      </div>

      <header className="bg-surface ring-border-subtle/60 space-y-2 rounded-[var(--card-radius)] p-4 shadow-[var(--shadow-sm)] ring-1 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <h1 className="font-display text-text-primary text-xl font-bold tracking-tight sm:text-2xl">
            {kitchenName}
          </h1>
          <span
            className={
              isAcceptingOrders
                ? "text-success inline-flex shrink-0 items-center gap-1.5 pt-1 text-xs font-semibold"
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

        <p className="text-text-secondary tabular-nums-currency flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-medium sm:text-sm">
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

        <p className="text-text-secondary max-w-3xl text-sm leading-relaxed">{description}</p>

        {fssaiNumber ? (
          <details className="text-text-secondary text-xs">
            <summary className="hover:text-text-primary focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] cursor-pointer items-center font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">
              View FSSAI registration number
            </summary>
            <p className="tabular-nums-currency text-text-primary pt-1 font-mono font-semibold">
              FSSAI License: {fssaiNumber}
            </p>
          </details>
        ) : null}
      </header>
    </div>
  );
}
