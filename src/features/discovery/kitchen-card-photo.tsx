// src/features/discovery/kitchen-card-photo.tsx
// 16:9 food photography frame for KitchenCard with diet pill, tiffin scrim, and favorite heart toggle.
"use client";

import Image from "next/image";
import { useState } from "react";

import { CulinaryArtwork } from "@/components/patterns/culinary-artwork";
import { DietaryMark } from "@/components/patterns/dietary-mark";
import { FavoriteKitchenButton } from "@/features/discovery/favorite-kitchen-button";
import { isOptimizableImageSrc } from "@/lib/media/image-optimization";
import { buildKitchenCoverAlt } from "@/lib/seo/alt-text";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { DietaryType } from "@/lib/validation/catalog.schema";

export interface KitchenCardPhotoProps {
  readonly kitchenId: string;
  readonly displayName: string;
  readonly localityName?: string | undefined;
  readonly photoUrl: string;
  readonly priority: boolean;
  readonly sizes?: string | undefined;
  readonly isPureVeg: boolean;
  readonly dietaryList: readonly DietaryType[];
  readonly lowestPerMealPaise?: number | null | undefined;
  readonly showTiffinScrim: boolean;
  readonly isFavorited?: boolean | undefined;
  readonly isAuthenticated: boolean;
}

const DEFAULT_KITCHEN_CARD_SIZES = "(max-width: 640px) 92vw, (max-width: 1024px) 50vw, 33vw";

/** Renders the responsive 16:9 kitchen card banner, fallback artwork, diet overlay, and favorite toggle. */
export function KitchenCardPhoto({
  kitchenId,
  displayName,
  localityName,
  photoUrl,
  priority,
  sizes = DEFAULT_KITCHEN_CARD_SIZES,
  isPureVeg,
  dietaryList,
  lowestPerMealPaise,
  showTiffinScrim,
  isFavorited,
  isAuthenticated,
}: KitchenCardPhotoProps) {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <div
      data-testid="kitchen-card-photo"
      className="from-primary-subtle via-surface-muted to-surface relative aspect-[16/9] w-full overflow-hidden bg-gradient-to-br"
    >
      {!imageFailed ? (
        <Image
          unoptimized={!isOptimizableImageSrc(photoUrl)}
          fill
          priority={priority}
          {...(priority ? { fetchPriority: "high" as const } : {})}
          loading={priority ? "eager" : "lazy"}
          decoding={priority ? "sync" : "async"}
          src={photoUrl}
          alt={buildKitchenCoverAlt({ kitchenName: displayName, localityName, isPureVeg })}
          sizes={sizes}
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

      {isPureVeg ? (
        <div className="relative z-[1] p-2.5">
          <span className="bg-surface/95 text-success inline-flex items-center gap-1 rounded-[var(--badge-radius)] px-2 py-0.5 text-[11px] font-semibold shadow-xs">
            <DietaryMark dietaryType="veg" showLabel={false} size="sm" />
            <span>Pure Veg</span>
          </span>
        </div>
      ) : dietaryList.length > 0 ? (
        <div className="relative z-[1] p-2.5">
          <span className="bg-surface/95 inline-flex items-center gap-1 rounded-[var(--badge-radius)] px-1.5 py-0.5 shadow-xs">
            {dietaryList.map((type) => (
              <DietaryMark key={type} dietaryType={type} showLabel={false} size="sm" />
            ))}
          </span>
        </div>
      ) : null}

      {isFavorited !== undefined ? (
        <div className="absolute top-2 right-2 z-[2]">
          <FavoriteKitchenButton
            kitchenId={kitchenId}
            initialFavorited={isFavorited}
            isAuthenticated={isAuthenticated}
            compactOverlay
          />
        </div>
      ) : null}

      {showTiffinScrim && lowestPerMealPaise ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] flex items-end bg-gradient-to-t from-black/75 via-black/35 to-transparent px-3 pt-8 pb-2.5">
          <span
            data-testid="kitchen-tiffin-pill"
            className="tabular-nums-currency inline-flex items-center rounded-[var(--badge-radius)] bg-black/65 px-2.5 py-0.5 text-xs font-semibold text-white"
          >
            Tiffins from {formatInrFromPaise(lowestPerMealPaise)}/meal
          </span>
        </div>
      ) : null}
    </div>
  );
}
