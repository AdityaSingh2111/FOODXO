// src/features/discovery/dish-stepper.tsx
// Fixed-width 104px ADD-to-stepper control shared identically by DishCard and DishDetailSheet.
"use client";

import { Minus, Plus } from "lucide-react";

import { Button } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

export interface DishStepperProps {
  readonly dishName: string;
  readonly quantity: number;
  readonly maxQuantity: number;
  readonly disabled: boolean;
  readonly onAdjustQuantity: (delta: number) => void;
  readonly className?: string | undefined;
}

/**
 * Width-locked `w-[104px]` quantity control preventing horizontal jump between idle `ADD` and
 * active `− N +` states while keeping rapid single-click tapping responsive (`preventDoubleClick={false}`).
 */
export function DishStepper({
  dishName,
  quantity,
  maxQuantity,
  disabled,
  onAdjustQuantity,
  className,
}: DishStepperProps) {
  const addDisabled = disabled || maxQuantity <= 0;

  if (quantity <= 0) {
    return (
      <Button
        type="button"
        variant="outline"
        size="md"
        preventDoubleClick={false}
        disabled={addDisabled}
        onClick={() => onAdjustQuantity(1)}
        aria-label={`Add ${dishName}`}
        className={cn(
          "bg-surface text-primary border-primary/35 hover:bg-primary-subtle w-[104px] shrink-0 gap-1 rounded-xl px-2 text-xs font-extrabold tracking-wider uppercase shadow-md",
          className
        )}
      >
        <span>ADD</span>
        <Plus aria-hidden="true" className="size-3.5" />
      </Button>
    );
  }

  return (
    <div
      className={cn(
        "bg-primary text-primary-fg flex min-h-[var(--control-hit-size)] w-[104px] shrink-0 items-center justify-between overflow-hidden rounded-xl shadow-md",
        className
      )}
    >
      <Button
        type="button"
        variant="ghost"
        size="md"
        preventDoubleClick={false}
        disabled={disabled || quantity <= 0}
        onClick={() => onAdjustQuantity(-1)}
        aria-label={`Decrease quantity for ${dishName}`}
        className="text-primary-fg hover:bg-primary-hover min-w-0 flex-1 rounded-none rounded-l-xl px-0"
      >
        <Minus aria-hidden="true" className="size-3.5" />
      </Button>
      <span
        aria-live="polite"
        aria-label={`${dishName} quantity`}
        className="tabular-nums-currency min-w-[22px] text-center text-sm font-bold"
      >
        {quantity}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="md"
        preventDoubleClick={false}
        disabled={disabled || quantity >= maxQuantity}
        onClick={() => onAdjustQuantity(1)}
        aria-label={`Increase quantity for ${dishName}`}
        className="text-primary-fg hover:bg-primary-hover min-w-0 flex-1 rounded-none rounded-r-xl px-0"
      >
        <Plus aria-hidden="true" className="size-3.5" />
      </Button>
    </div>
  );
}
