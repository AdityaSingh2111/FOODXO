// src/features/discovery/dish-detail-sheet.tsx
// Tap-to-inspect modal/BottomSheet displaying full dish photo, description, allergens, and synchronized ADD/stepper.
"use client";

import Image from "next/image";
import { useState } from "react";

import { CulinaryArtwork, DietaryMark, MoneyDisplay } from "@/components/patterns";
import { Badge, ResponsiveModal } from "@/components/ui";
import { DishStepper } from "@/features/discovery/dish-stepper";
import { isOptimizableImageSrc } from "@/lib/media/image-optimization";
import { cn } from "@/lib/utils/cn";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { ScheduleMenuItemView } from "@/features/discovery/schedule-dish-card";
import type { DietaryType } from "@/lib/validation/catalog.schema";

const ARTWORK_BY_DIET = {
  veg: "dish-veg",
  egg: "dish-egg",
  non_veg: "dish-non-veg",
} as const satisfies Record<DietaryType, "dish-veg" | "dish-egg" | "dish-non-veg">;

export interface DishDetailSheetProps {
  readonly item: ScheduleMenuItemView;
  readonly resolvedPhotoUrl: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly quantity: number;
  readonly slotDisabled: boolean;
  readonly onAdjustQuantity: (delta: number) => void;
}

/**
 * Responsive detail sheet/dialog surfaced on dish tap with full photo, description, allergens, and
 * synced quantity stepper sharing exact state with `ScheduleDishCard`.
 */
export function DishDetailSheet({
  item,
  resolvedPhotoUrl,
  open,
  onOpenChange,
  quantity,
  slotDisabled,
  onAdjustQuantity,
}: DishDetailSheetProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const cap = Math.max(0, Math.min(item.remainingPortions, item.maxPerOrder));
  const soldOut = item.remainingPortions <= 0;
  const lowStock = !soldOut && item.remainingPortions <= 5;

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      title={item.name}
      description={item.portionDescription}
      className="sm:max-w-md"
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <div className="space-y-0.5">
            <MoneyDisplay amountPaise={item.unitPricePaise} size="lg" />
            {item.packagingFeePaise > 0 ? (
              <p className="text-text-tertiary tabular-nums-currency text-xs">
                +{formatInrFromPaise(item.packagingFeePaise)} packaging
              </p>
            ) : null}
          </div>
          <DishStepper
            dishName={item.name}
            quantity={quantity}
            maxQuantity={cap}
            disabled={slotDisabled}
            onAdjustQuantity={onAdjustQuantity}
          />
        </div>
      }
    >
      <div className="space-y-3" data-testid="dish-detail-sheet">
        <div
          className={cn(
            "bg-surface-muted relative aspect-[16/10] w-full overflow-hidden rounded-[var(--card-radius)]",
            soldOut && "grayscale"
          )}
        >
          {!imageFailed ? (
            <Image
              unoptimized={!isOptimizableImageSrc(resolvedPhotoUrl)}
              fill
              decoding="async"
              src={resolvedPhotoUrl}
              alt={item.name}
              sizes="(max-width: 640px) 100vw, 448px"
              className="object-cover"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <div aria-hidden="true" className="flex h-full w-full items-center justify-center p-4">
              <CulinaryArtwork variant={ARTWORK_BY_DIET[item.dietaryType]} />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DietaryMark dietaryType={item.dietaryType} />
          {soldOut ? (
            <Badge variant="danger">Sold out</Badge>
          ) : lowStock ? (
            <Badge variant="warning">Only {item.remainingPortions} left</Badge>
          ) : null}
        </div>

        {item.description ? (
          <p className="text-text-secondary text-sm leading-relaxed">{item.description}</p>
        ) : null}

        {item.allergenTags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5" aria-label="Allergens">
            {item.allergenTags.map((tag) => (
              <Badge key={tag} variant="warning">
                Contains {tag}
              </Badge>
            ))}
          </div>
        ) : null}
      </div>
    </ResponsiveModal>
  );
}
