// src/features/discovery/schedule-dish-card.tsx
// Focused scheduled dish card with FSSAI dietary mark, allergens, stock badge, and 44px steppers.
"use client";

import { Minus, Plus } from "lucide-react";

import { DietaryMark, MoneyDisplay } from "@/components/patterns";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";

import type { DietaryType } from "@/lib/validation/catalog.schema";

export interface ScheduleMenuItemView {
  readonly menuScheduleItemId: string;
  readonly name: string;
  readonly description: string;
  readonly portionDescription: string;
  readonly dietaryType: DietaryType;
  readonly allergenTags: readonly string[];
  readonly unitPricePaise: number;
  readonly packagingFeePaise: number;
  readonly remainingPortions: number;
  readonly maxPerOrder: number;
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

/**
 * Displays dish details, dietary classification, allergen warnings, live remaining stock,
 * and accessible 44px minimum touch-target quantity controls.
 */
export function ScheduleDishCard({
  item,
  quantity,
  slotDisabled,
  onAdjustQuantity,
}: ScheduleDishCardProps) {
  const cap = Math.max(0, Math.min(item.remainingPortions, item.maxPerOrder));
  const soldOut = item.remainingPortions <= 0;

  return (
    <Card className="flex flex-col justify-between">
      <CardHeader className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <DietaryMark dietaryType={item.dietaryType} />
          <Badge variant={soldOut ? "danger" : "neutral"}>
            {soldOut ? "Sold out" : `${item.remainingPortions} left`}
          </Badge>
        </div>
        <CardTitle className="text-base">{item.name}</CardTitle>
        <CardDescription>{item.description}</CardDescription>
      </CardHeader>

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
