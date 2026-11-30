// src/features/discovery/schedule-dish-card.tsx
// Storefront scheduled dish card with aspect-[4/3] media frame, scarcity badge, and 44px steppers.
"use client";

import { Minus, Plus } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

import { CulinaryArtwork, DietaryMark, MoneyDisplay } from "@/components/patterns";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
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
}

export interface ScheduleDishCardProps {
  /** Dish entry bound to a published meal schedule. */
  readonly item: ScheduleMenuItemView;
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
 * Displays dish media frame (or token fallback), dietary mark, low-stock scarcity badge,
 * allergens, tabular INR pricing, and 44px minimum touch-target quantity controls.
 */
export function ScheduleDishCard({
  item,
  quantity,
  slotDisabled,
  onAdjustQuantity,
}: ScheduleDishCardProps) {
  const [imageFailed, setImageFailed] = useState(false);

  const cap = Math.max(0, Math.min(item.remainingPortions, item.maxPerOrder));
  const soldOut = item.remainingPortions <= 0;
  const lowStock = !soldOut && item.remainingPortions <= 5;
  const showPhoto = Boolean(item.imageUrl) && !imageFailed;

  return (
    <Card className="hover:border-border-control/70 flex flex-col justify-between overflow-hidden transition-shadow duration-[var(--duration-fast)] hover:shadow-md">
      <div>
        <div
          className={cn(
            "border-border-subtle relative aspect-[4/3] w-full overflow-hidden border-b bg-gradient-to-br",
            PLACEHOLDER_GRADIENT_BY_DIET[item.dietaryType]
          )}
        >
          {showPhoto && item.imageUrl ? (
            <Image
              unoptimized
              fill
              loading="eager"
              decoding="sync"
              src={item.imageUrl}
              alt={item.name}
              sizes="(max-width: 640px) 100vw, 50vw"
              className="object-cover"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <div aria-hidden="true" className="flex h-full w-full items-center justify-center p-4">
              <CulinaryArtwork variant={ARTWORK_BY_DIET[item.dietaryType]} />
            </div>
          )}

          <div className="bg-surface-overlay/90 border-border-subtle absolute top-2.5 left-2.5 rounded-[var(--badge-radius)] border px-2 py-1">
            <DietaryMark dietaryType={item.dietaryType} />
          </div>

          <div className="absolute top-2.5 right-2.5">
            {soldOut ? (
              <Badge variant="danger" className="bg-surface-overlay/95">
                Sold out
              </Badge>
            ) : lowStock ? (
              <Badge variant="warning" className="bg-surface-overlay/95">
                Only {item.remainingPortions}{" "}
                {item.remainingPortions === 1 ? "portion" : "portions"} left
              </Badge>
            ) : (
              <Badge variant="neutral" className="bg-surface-overlay/95">
                {item.remainingPortions} left
              </Badge>
            )}
          </div>
        </div>

        <CardHeader className="space-y-1.5 pt-4">
          <CardTitle className="text-base">{item.name}</CardTitle>
          <CardDescription>{item.description}</CardDescription>
        </CardHeader>
      </div>

      <CardContent className="space-y-3">
        <p className="text-text-secondary text-xs font-medium">
          Portion: {item.portionDescription} · Max {item.maxPerOrder} per order
        </p>

        {item.allergenTags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5" aria-label="Allergens">
            {item.allergenTags.map((tag) => (
              <Badge key={tag} variant="warning">
                Contains {tag}
              </Badge>
            ))}
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-3 pt-1">
          <MoneyDisplay amountPaise={item.unitPricePaise} size="md" />

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="md"
              disabled={slotDisabled || quantity <= 0}
              onClick={() => onAdjustQuantity(-1)}
              aria-label={`Decrease quantity for ${item.name}`}
              className="min-w-[var(--btn-height-md)] px-0"
            >
              <Minus aria-hidden="true" className="size-4" />
            </Button>
            <span
              aria-live="polite"
              aria-label={`${item.name} quantity`}
              className="tabular-nums-currency text-text-primary min-w-6 text-center text-sm font-semibold"
            >
              {quantity}
            </span>
            <Button
              type="button"
              variant="outline"
              size="md"
              disabled={slotDisabled || quantity >= cap}
              onClick={() => onAdjustQuantity(1)}
              aria-label={`Increase quantity for ${item.name}`}
              className="min-w-[var(--btn-height-md)] px-0"
            >
              <Plus aria-hidden="true" className="size-4" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
