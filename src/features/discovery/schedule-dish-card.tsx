// src/features/discovery/schedule-dish-card.tsx
// Compact horizontal menu row with 108px square photo and floating ADD-to-stepper control.
"use client";

import { Minus, Plus } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

import { CulinaryArtwork, DietaryMark, MoneyDisplay } from "@/components/patterns";
import { Badge } from "@/components/ui";
import { resolveDishPhotoUrl } from "@/config/meal-photos";
import { cn } from "@/lib/utils/cn";

import type { DietaryType } from "@/lib/validation/catalog.schema";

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
  /** Currently selected portion count for this dish. */
  readonly quantity: number;
  /** Disables ordering interactions when slot cutoff passed or kitchen paused. */
  readonly slotDisabled: boolean;
  /** Increments (+1) or decrements (-1) selected quantity. */
  readonly onAdjustQuantity: (delta: number) => void;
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
 * Displays a compact horizontal storefront dish row with dietary & scarcity metadata on the left
 * and a 108px rounded dish image overlapped by an ADD pill that morphs into a terracotta stepper.
 */
export function ScheduleDishCard({
  item,
  mealSlot,
  quantity,
  slotDisabled,
  onAdjustQuantity,
}: ScheduleDishCardProps) {
  const [imageFailed, setImageFailed] = useState(false);

  const cap = Math.max(0, Math.min(item.remainingPortions, item.maxPerOrder));
  const soldOut = item.remainingPortions <= 0;
  const lowStock = !soldOut && item.remainingPortions <= 5;
  const resolvedPhotoUrl = resolveDishPhotoUrl(
    item.photoUrl ?? item.imageUrl,
    `${item.name}-${item.category ?? mealSlot ?? ""}`
  );
  const showPhoto = !imageFailed;
  const addDisabled = slotDisabled || cap <= 0;

  return (
    <article
      className={cn(
        "flex items-start justify-between gap-4 py-4 transition-opacity duration-[var(--duration-fast)]",
        soldOut && "opacity-75"
      )}
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <DietaryMark dietaryType={item.dietaryType} />

          {soldOut ? (
            <Badge variant="danger">Sold out</Badge>
          ) : lowStock ? (
            <Badge variant="warning">
              Only {item.remainingPortions} {item.remainingPortions === 1 ? "portion" : "portions"}{" "}
              left
            </Badge>
          ) : (
            <span className="text-text-tertiary text-xs font-medium">
              {item.remainingPortions} left
            </span>
          )}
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

        <p className="text-text-tertiary text-xs font-medium">
          {item.portionDescription} · Max {item.maxPerOrder}
        </p>

        {item.allergenTags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-0.5" aria-label="Allergens">
            {item.allergenTags.map((tag) => (
              <Badge key={tag} variant="warning">
                Contains {tag}
              </Badge>
            ))}
          </div>
        ) : null}
      </div>

      <div className="relative w-[108px] shrink-0 pb-5">
        <div
          className={cn(
            "border-border-subtle relative size-[108px] overflow-hidden rounded-2xl border bg-gradient-to-br",
            PLACEHOLDER_GRADIENT_BY_DIET[item.dietaryType],
            soldOut && "grayscale"
          )}
        >
          {showPhoto ? (
            <Image
              unoptimized
              fill
              loading="eager"
              decoding="sync"
              src={resolvedPhotoUrl}
              alt={item.name}
              sizes="108px"
              className="object-cover"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <div aria-hidden="true" className="flex h-full w-full items-center justify-center p-2">
              <CulinaryArtwork variant={ARTWORK_BY_DIET[item.dietaryType]} />
            </div>
          )}
        </div>

        <div className="absolute bottom-0 left-1/2 flex -translate-x-1/2 items-center justify-center">
          {quantity <= 0 ? (
            <button
              type="button"
              disabled={addDisabled}
              onClick={() => onAdjustQuantity(1)}
              aria-label={`Add ${item.name}`}
              className={cn(
                "bg-surface text-primary border-primary/35 hover:bg-primary-subtle focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] min-w-[96px] items-center justify-center gap-1 rounded-xl border px-3 text-xs font-extrabold tracking-wider uppercase shadow-md transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.97] motion-reduce:transform-none",
                "disabled:pointer-events-none disabled:opacity-50"
              )}
            >
              <span>ADD</span>
              <Plus aria-hidden="true" className="size-3.5" />
            </button>
          ) : (
            <div className="bg-primary text-primary-fg flex min-h-[var(--control-hit-size)] w-[112px] items-center justify-between rounded-xl shadow-md">
              <button
                type="button"
                disabled={slotDisabled || quantity <= 0}
                onClick={() => onAdjustQuantity(-1)}
                aria-label={`Decrease quantity for ${item.name}`}
                className="hover:bg-primary-hover focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] min-w-[44px] items-center justify-center rounded-l-xl transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-offset-1 active:scale-95 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transform-none"
              >
                <Minus aria-hidden="true" className="size-3.5" />
              </button>
              <span
                aria-live="polite"
                aria-label={`${item.name} quantity`}
                className="tabular-nums-currency min-w-[24px] text-center text-sm font-bold"
              >
                {quantity}
              </span>
              <button
                type="button"
                disabled={slotDisabled || quantity >= cap}
                onClick={() => onAdjustQuantity(1)}
                aria-label={`Increase quantity for ${item.name}`}
                className="hover:bg-primary-hover focus-visible:outline-focus-ring inline-flex min-h-[var(--control-hit-size)] min-w-[44px] items-center justify-center rounded-r-xl transition-transform duration-100 focus-visible:outline-2 focus-visible:outline-offset-1 active:scale-95 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transform-none"
              >
                <Plus aria-hidden="true" className="size-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
