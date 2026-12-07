// src/features/discovery/schedule-dish-card.tsx
// Horizontal dish row with 108px photo, tap-to-inspect DishDetailSheet, and fixed 104px ADD/stepper.
"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useState } from "react";

import { CulinaryArtwork, DietaryMark, MoneyDisplay } from "@/components/patterns";
import { Badge } from "@/components/ui";
import { resolveDishPhotoUrl } from "@/config/meal-photos";
import { DishStepper } from "@/features/discovery/dish-stepper";
import { isOptimizableImageSrc } from "@/lib/media/image-optimization";
import { buildDishPhotoAlt } from "@/lib/seo/alt-text";
import { cn } from "@/lib/utils/cn";

import type { DietaryType } from "@/lib/validation/catalog.schema";

const DishDetailSheet = dynamic(
  () => import("@/features/discovery/dish-detail-sheet").then((mod) => mod.DishDetailSheet),
  { ssr: false, loading: () => null }
);

export interface ScheduleMenuItemView {
  readonly menuScheduleItemId: string;
  readonly menuItemId?: string | undefined;
  readonly name: string;
  readonly description: string;
  readonly portionDescription: string;
  readonly dietaryType: DietaryType;
  readonly allergenTags: readonly string[];
  readonly unitPricePaise: number;
  readonly packagingFeePaise: number;
  readonly remainingPortions: number;
  readonly maxPerOrder: number;
  readonly imageUrl?: string | null | undefined;
  readonly photoUrl?: string | null | undefined;
  readonly category?: string | null | undefined;
}

export interface ScheduleDishCardProps {
  /** Dish entry bound to a published meal schedule. */
  readonly item: ScheduleMenuItemView;
  /** Meal slot context (`breakfast`, `lunch`, `snacks`, `dinner`) used for photo fallback matching. */
  readonly mealSlot?: string | undefined;
  /** Kitchen display name used for semantic dish image alt text. */
  readonly kitchenName?: string | undefined;
  /** Currently selected portion count for this dish. */
  readonly quantity: number;
  /** Disables ordering interactions when slot cutoff passed or kitchen paused. */
  readonly slotDisabled: boolean;
  /** Increments (+1) or decrements (-1) selected quantity. */
  readonly onAdjustQuantity: (delta: number) => void;
  /** Optional parent-hoisted detail inspector to avoid mounting one modal tree per dish card. */
  readonly onInspectDish?:
    ((item: ScheduleMenuItemView, resolvedPhotoUrl: string) => void) | undefined;
}

const PLACEHOLDER_GRADIENT_BY_DIET: Readonly<Record<DietaryType, string>> = {
  veg: "from-success-bg via-surface to-surface-muted",
  egg: "from-warning-bg via-surface to-surface-muted",
  non_veg: "from-primary-subtle via-surface to-surface-muted",
};

const ARTWORK_BY_DIET = {
  veg: "dish-veg",
  egg: "dish-egg",
  non_veg: "dish-non-veg",
} as const satisfies Record<DietaryType, "dish-veg" | "dish-egg" | "dish-non-veg">;

/**
 * Displays a crisp horizontal dish row where tapping photo/details opens `DishDetailSheet`
 * while the sibling `w-[104px]` `ADD` / `− N +` stepper prevents horizontal overhang and jitter.
 */
export function ScheduleDishCard({
  item,
  mealSlot,
  kitchenName,
  quantity,
  slotDisabled,
  onAdjustQuantity,
  onInspectDish,
}: ScheduleDishCardProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [hasOpenedDetail, setHasOpenedDetail] = useState(false);

  const cap = Math.max(0, Math.min(item.remainingPortions, item.maxPerOrder));
  const soldOut = item.remainingPortions <= 0;
  const lowStock = !soldOut && item.remainingPortions <= 5;
  const resolvedPhotoUrl = resolveDishPhotoUrl(
    item.photoUrl ?? item.imageUrl,
    `${item.name}-${item.category ?? mealSlot ?? ""}`
  );

  function handleOpenDetails() {
    if (onInspectDish) {
      onInspectDish(item, resolvedPhotoUrl);
      return;
    }
    setHasOpenedDetail(true);
    setDetailOpen(true);
  }

  return (
    <>
      <article
        className={cn(
          "flex items-start justify-between gap-4 py-4 transition-opacity duration-[var(--duration-fast)]",
          soldOut && "opacity-75"
        )}
      >
        <button
          type="button"
          onClick={handleOpenDetails}
          aria-label={`View details for ${item.name}`}
          className="focus-visible:outline-focus-ring min-w-0 flex-1 space-y-1.5 rounded-[var(--radius-md)] text-left focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <div className="flex flex-wrap items-center gap-2">
            <DietaryMark dietaryType={item.dietaryType} />
            {soldOut ? (
              <Badge variant="danger">Sold out</Badge>
            ) : lowStock ? (
              <Badge variant="warning">
                Only {item.remainingPortions}{" "}
                {item.remainingPortions === 1 ? "portion" : "portions"} left
              </Badge>
            ) : null}
          </div>

          <h3 className="font-display text-text-primary text-base leading-snug font-bold">
            {item.name}
          </h3>

          <MoneyDisplay amountPaise={item.unitPricePaise} size="md" />

          {item.description ? (
            <p className="text-text-secondary line-clamp-2 text-sm leading-relaxed">
              {item.description}
            </p>
          ) : null}

          <p className="text-text-tertiary text-xs font-medium">{item.portionDescription}</p>

          {item.allergenTags.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 pt-0.5" aria-label="Allergens">
              {item.allergenTags.map((tag) => (
                <Badge key={tag} variant="warning">
                  Contains {tag}
                </Badge>
              ))}
            </div>
          ) : null}
        </button>

        <div className="relative w-[108px] shrink-0 pb-6">
          <div
            className={cn(
              "border-border-subtle relative size-[108px] overflow-hidden rounded-xl border bg-gradient-to-br",
              PLACEHOLDER_GRADIENT_BY_DIET[item.dietaryType],
              soldOut && "grayscale"
            )}
          >
            {!imageFailed ? (
              <Image
                unoptimized={!isOptimizableImageSrc(resolvedPhotoUrl)}
                fill
                loading="lazy"
                decoding="async"
                src={resolvedPhotoUrl}
                alt={buildDishPhotoAlt({
                  dishName: item.name,
                  dietaryType: item.dietaryType,
                  mealSlot,
                  kitchenName,
                })}
                sizes="108px"
                className="object-cover"
                onError={() => setImageFailed(true)}
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex h-full w-full items-center justify-center p-2"
              >
                <CulinaryArtwork variant={ARTWORK_BY_DIET[item.dietaryType]} />
              </span>
            )}
            <button
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              onClick={handleOpenDetails}
              className="absolute inset-0 z-[1] cursor-pointer"
            />
          </div>

          <div className="absolute bottom-0 left-1/2 -translate-x-1/2">
            <DishStepper
              dishName={item.name}
              quantity={quantity}
              maxQuantity={cap}
              disabled={slotDisabled}
              onAdjustQuantity={onAdjustQuantity}
            />
          </div>
        </div>
      </article>

      {!onInspectDish && (detailOpen || hasOpenedDetail) ? (
        <DishDetailSheet
          item={item}
          resolvedPhotoUrl={resolvedPhotoUrl}
          open={detailOpen}
          onOpenChange={setDetailOpen}
          quantity={quantity}
          slotDisabled={slotDisabled}
          onAdjustQuantity={onAdjustQuantity}
        />
      ) : null}
    </>
  );
}
