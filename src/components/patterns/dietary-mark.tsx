// src/components/patterns/dietary-mark.tsx
// Server-compatible Indian FSSAI-style dietary mark combining distinct shape, semantic colour, and text label.
import { cn } from "@/lib/utils/cn";

import type { DietaryType } from "@/lib/validation/catalog.schema";

export type DietaryMarkSize = "sm" | "md";

export interface DietaryMarkProps extends Omit<React.ComponentProps<"span">, "children"> {
  /** Dietary classification (`veg`, `egg`, or `non_veg`). */
  dietaryType: DietaryType;
  /** Renders the visible text label beside the symbol so meaning never depends on colour alone. */
  showLabel?: boolean | undefined;
  /** Marks the symbol purely decorative when embedded inside an already-labelled button. */
  decorative?: boolean | undefined;
  /** Symbol footprint (`sm` or `md`). */
  size?: DietaryMarkSize | undefined;
}

const DIETARY_META: Record<
  DietaryType,
  {
    shortLabel: string;
    accessibleLabel: string;
    borderClass: string;
    fillClass: string;
    textClass: string;
  }
> = {
  veg: {
    shortLabel: "Veg",
    accessibleLabel: "Vegetarian",
    borderClass: "border-success",
    fillClass: "bg-success text-success",
    textClass: "text-success",
  },
  egg: {
    shortLabel: "Egg",
    accessibleLabel: "Contains Egg",
    borderClass: "border-warning",
    fillClass: "bg-warning text-warning",
    textClass: "text-warning",
  },
  non_veg: {
    shortLabel: "Non-Veg",
    accessibleLabel: "Non-Vegetarian",
    borderClass: "border-error",
    fillClass: "bg-error text-error",
    textClass: "text-error",
  },
};

const BOX_SIZE_CLASSES: Record<DietaryMarkSize, string> = {
  sm: "size-4",
  md: "size-5",
};

const SYMBOL_SIZE_CLASSES: Record<DietaryMarkSize, string> = {
  sm: "size-2",
  md: "size-2.5",
};

/**
 * Accessible dietary badge following Indian food-labelling conventions using
 * distinct internal geometry (circle, diamond, triangle) plus an accessible label.
 */
export function DietaryMark({
  dietaryType,
  showLabel = true,
  decorative = false,
  size = "sm",
  className,
  ...props
}: DietaryMarkProps) {
  const meta = DIETARY_META[dietaryType];

  return (
    <span className={cn("inline-flex items-center gap-1.5", className)} {...props}>
      <span
        {...(decorative
          ? { "aria-hidden": true }
          : { role: "img", "aria-label": meta.accessibleLabel })}
        className={cn(
          "bg-bg inline-flex shrink-0 items-center justify-center rounded-[var(--radius-sm)] border-2",
          BOX_SIZE_CLASSES[size],
          meta.borderClass
        )}
      >
        {dietaryType === "veg" ? (
          <span
            aria-hidden="true"
            className={cn("rounded-full", SYMBOL_SIZE_CLASSES[size], meta.fillClass)}
          />
        ) : dietaryType === "egg" ? (
          <span
            aria-hidden="true"
            className={cn(
              "rotate-45 rounded-[1px]",
              size === "sm" ? "size-1.5" : "size-2",
              meta.fillClass
            )}
          />
        ) : (
          <svg
            aria-hidden="true"
            viewBox="0 0 12 12"
            className={cn(SYMBOL_SIZE_CLASSES[size], meta.textClass)}
            fill="currentColor"
          >
            <polygon points="6,1.5 11,10.5 1,10.5" />
          </svg>
        )}
      </span>
      {showLabel ? (
        <span className={cn("font-sans text-xs font-medium", meta.textClass)}>
          {meta.shortLabel}
        </span>
      ) : null}
    </span>
  );
}
